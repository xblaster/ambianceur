import { DurableObject } from "cloudflare:workers";
import { Server, getServerByName, routePartykitRequest, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import {
  DECK,
  ERROR_MESSAGES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_PATTERN,
  createRoom,
  emptyAdminStats,
  isGame,
  nextDeadline,
  parseClientMessage,
  parseProfile,
  reduce,
  toPublicState,
  type AdminStats,
  type ClientMessage,
  type Deps,
  type ErrorCode,
  type Game,
  type GameEvent,
  type Phase,
  type PublicState,
  type RecentGameStat,
  type ReduceResult,
  type RoomState,
  type ServerMessage,
} from "@ambianceur/shared";
import { handleWapRequest } from "./wap";

type WorkerEnv = Env & {
  ADMIN_KEY?: string;
  ACCESS_TEAM?: string;
  ACCESS_AUD?: string;
  ACCESS_EMAIL?: string;
};
type ConnState = { deviceId: string };

const send = (conn: Connection, message: ServerMessage) => conn.send(JSON.stringify(message));
const sendError = (conn: Connection, code: ErrorCode) => send(conn, { type: "error", code, message: ERROR_MESSAGES[code] });

const DECK_IDS = new Set(DECK.map((q) => q.id));

// ---------- Vérification Cloudflare Access (comme kata.lo2k.net) ----------

interface JwkKey extends JsonWebKey {
  kid?: string;
  kty?: string;
}

const jwksCache: { team: string; at: number; keys: Map<string, CryptoKey> } = {
  team: "",
  at: 0,
  keys: new Map(),
};

function decodeBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((-input.length % 4 + 4) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getAccessKey(team: string, kid: string): Promise<CryptoKey | null> {
  const now = Date.now();
  const stale = jwksCache.team !== team || now - jwksCache.at > 3_600_000;
  if (!stale && jwksCache.keys.has(kid)) return jwksCache.keys.get(kid)!;
  if (jwksCache.team === team && now - jwksCache.at < 60_000 && jwksCache.keys.size > 0) {
    return jwksCache.keys.get(kid) ?? null;
  }
  const res = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!res.ok) return null;
  const body = (await res.json()) as { keys?: JwkKey[] };
  const next = new Map<string, CryptoKey>();
  for (const k of body.keys ?? []) {
    if (k.kty === "RSA" && k.kid) {
      const key = await crypto.subtle.importKey(
        "jwk",
        k,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      next.set(k.kid, key);
    }
  }
  jwksCache.team = team;
  jwksCache.at = now;
  jwksCache.keys = next;
  return next.get(kid) ?? null;
}

async function verifyAccessJwt(request: Request, env: WorkerEnv): Promise<boolean> {
  const team = env.ACCESS_TEAM?.trim();
  const aud = env.ACCESS_AUD?.trim();
  const email = env.ACCESS_EMAIL?.trim().toLowerCase();
  if (!team || !aud || !email) return false;

  const token = request.headers.get("Cf-Access-Jwt-Assertion")?.trim();
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  try {
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]!))) as { alg?: string; kid?: string };
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]!))) as {
      aud?: string | string[];
      iss?: string;
      exp?: number;
      email?: string;
    };
    if (header.alg !== "RS256" || !header.kid) return false;
    const expectedIss = `https://${team}.cloudflareaccess.com`;
    if (payload.iss !== expectedIss) return false;
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(aud)) return false;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return false;
    if (typeof payload.email !== "string" || payload.email.toLowerCase() !== email) return false;

    const key = await getAccessKey(team, header.kid);
    if (!key) return false;
    const signingInput = new Uint8Array(new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    const sig = decodeBase64Url(parts[2]!);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signingInput);
  } catch {
    return false;
  }
}

const RECENT_STATS_LIMIT = 15;

function bucketForDuration(durationMs: number): keyof AdminStats["buckets"] {
  const min = durationMs / 60_000;
  if (min < 2) return "under2m";
  if (min < 10) return "from2to10m";
  if (min < 30) return "from10to30m";
  return "over30m";
}

/** Catalogue persistant des questions retirées et des compteurs anonymes de parties (sans données joueurs). */
export class Catalog extends DurableObject<WorkerEnv> {
  async getRemovedIds(): Promise<string[]> {
    return (await this.ctx.storage.get<string[]>("removedIds")) ?? [];
  }

  async setRemoved(id: string, removed: boolean): Promise<string[]> {
    const current = new Set(await this.getRemovedIds());
    if (removed) current.add(id);
    else current.delete(id);
    const next = [...current];
    await this.ctx.storage.put("removedIds", next);
    return next;
  }

  async restoreAll(): Promise<string[]> {
    await this.ctx.storage.put("removedIds", []);
    return [];
  }

  async getStats(): Promise<AdminStats> {
    const raw = await this.ctx.storage.get<Partial<AdminStats>>("stats");
    const base = emptyAdminStats();
    if (!raw) return base;
    return {
      ...base,
      ...raw,
      buckets: { ...base.buckets, ...(raw.buckets ?? {}) },
      recent: Array.isArray(raw.recent) ? raw.recent : [],
    };
  }

  async recordRoomCreated(): Promise<void> {
    const stats = await this.getStats();
    stats.roomsCreated += 1;
    await this.ctx.storage.put("stats", stats);
  }

  async recordGameStarted(): Promise<void> {
    const stats = await this.getStats();
    stats.gamesStarted += 1;
    await this.ctx.storage.put("stats", stats);
  }

  async recordGameFinished(entry: RecentGameStat): Promise<void> {
    const stats = await this.getStats();
    const durationMs = Math.max(0, Math.round(entry.durationMs));
    const rounds = Math.max(0, Math.round(entry.rounds));
    stats.gamesFinished += 1;
    stats.totalDurationMs += durationMs;
    stats.minDurationMs = stats.minDurationMs === null ? durationMs : Math.min(stats.minDurationMs, durationMs);
    stats.maxDurationMs = stats.maxDurationMs === null ? durationMs : Math.max(stats.maxDurationMs, durationMs);
    stats.totalRounds += rounds;
    stats.buckets[bucketForDuration(durationMs)] += 1;
    stats.recent = [{ endedAt: entry.endedAt, durationMs, rounds }, ...stats.recent].slice(0, RECENT_STATS_LIMIT);
    await this.ctx.storage.put("stats", stats);
  }
}

const WAP_LEASE_MS = 35_000;

/** Une instance = une salle, état en mémoire uniquement (design D1/D2). */
export class Room extends Server<WorkerEnv> {
  static override options = { hibernate: false };

  room: RoomState | null = null;
  timer: ReturnType<typeof setTimeout> | null = null;
  gameStartedAt: number | null = null;
  lastRoundNumber = 0;
  wapLeases = new Map<string, number>();
  deps: Deps = { deck: DECK, random: Math.random, newId: () => crypto.randomUUID().slice(0, 8) };
  now: () => number = Date.now;

  /** Synchronise le paquet actif avec les suppressions décidées en admin. */
  async syncDeck() {
    if (!this.env.Catalog) return;
    const catalog = this.env.Catalog.get(this.env.Catalog.idFromName("default"));
    const removed = new Set(await catalog.getRemovedIds());
    this.deps = { ...this.deps, deck: removed.size === 0 ? DECK : DECK.filter((q) => !removed.has(q.id)) };
  }

  /** RPC : réserve la salle. Renvoie false si elle est déjà active. */
  async claim(game: Game = "questions"): Promise<boolean> {
    if (this.room && !this.room.destroyed) return false;
    await this.syncDeck();
    this.room = createRoom(this.name, this.now(), game);
    this.schedule();
    return true;
  }

  /** RPC : la salle est-elle active ? */
  async exists(): Promise<boolean> {
    return !!this.room && !this.room.destroyed;
  }

  /** RPC : rejoint/rafraîchit l'état d'un client WAP (polling HTTP sans WebSocket). */
  async wapState(rawProfile: { deviceId: string; pseudo: string; avatar: string }): Promise<
    { ok: true; state: PublicState } | { ok: false; error: ErrorCode }
  > {
    if (!this.room || this.room.destroyed) return { ok: false, error: "not_found" };
    const profile = parseProfile(rawProfile);
    if (!profile) return { ok: false, error: "invalid_profile" };
    const now = this.now();
    const active =
      this.wapLeases.has(profile.deviceId) && this.room.players.some((p) => p.deviceId === profile.deviceId);
    if (!active) {
      const result = this.apply({ type: "connect", now, profile });
      if (result.rejected) return { ok: false, error: result.rejected };
    }
    this.wapLeases.set(profile.deviceId, now + WAP_LEASE_MS);
    this.schedule();
    this.broadcastState();
    return { ok: true, state: toPublicState(this.room, profile.deviceId, now, this.deps.deck) };
  }

  /** RPC : applique une action d'un client WAP et renvoie son nouvel état public. */
  async wapMessage(
    rawProfile: { deviceId: string; pseudo: string; avatar: string },
    message: ClientMessage,
  ): Promise<{ ok: true; state: PublicState } | { ok: false; error: ErrorCode }> {
    const joined = await this.wapState(rawProfile);
    if (!joined.ok) return joined;
    const now = this.now();
    const result = this.apply({ type: "message", now, deviceId: rawProfile.deviceId, message });
    this.broadcastState();
    if (result.errors.length > 0) return { ok: false, error: result.errors[0]!.code };
    if (!this.room || this.room.destroyed) return { ok: false, error: "not_found" };
    return { ok: true, state: toPublicState(this.room, rawProfile.deviceId, now, this.deps.deck) };
  }

  override onConnect(conn: Connection<ConnState>, ctx: ConnectionContext) {
    if (!this.room || this.room.destroyed) {
      send(conn, { type: "gone", reason: "not_found" });
      conn.close(4404, "not_found");
      return;
    }
    const params = new URL(ctx.request.url).searchParams;
    const profile = parseProfile({
      deviceId: params.get("deviceId"),
      pseudo: params.get("pseudo"),
      avatar: params.get("avatar"),
    });
    if (!profile) {
      sendError(conn, "invalid_profile");
      conn.close(4400, "invalid_profile");
      return;
    }
    const result = this.apply({ type: "connect", now: this.now(), profile });
    if (result.rejected) {
      if (result.rejected === "kicked") send(conn, { type: "kicked" });
      else sendError(conn, result.rejected);
      conn.close(4403, result.rejected);
      return;
    }
    conn.setState({ deviceId: profile.deviceId });
    this.broadcastState();
  }

  override onMessage(conn: Connection<ConnState>, raw: WSMessage) {
    const deviceId = conn.state?.deviceId;
    if (!deviceId || !this.room || typeof raw !== "string") return;
    const message = parseClientMessage(raw);
    if (!message) {
      sendError(conn, "invalid_message");
      return;
    }
    this.apply({ type: "message", now: this.now(), deviceId, message });
    this.broadcastState();
  }

  override onClose(conn: Connection<ConnState>) {
    const deviceId = conn.state?.deviceId;
    if (!deviceId || !this.room) return;
    this.apply({ type: "disconnect", now: this.now(), deviceId });
    this.broadcastState();
  }

  /** Applique un événement à la logique pure et traite ses effets (erreurs, exclusions, destruction). */
  apply(event: GameEvent): ReduceResult {
    const prev = this.room!;
    const prevPhase = prev.phase;
    const prevEmptySince = prev.emptySince;
    const prevDestroyed = prev.destroyed;
    const prevRoundNumber = prev.roundNumber;

    const result = reduce(prev, event, this.deps);
    this.room = result.state;

    const idle = (phase: Phase) => phase === "lobby" || phase === "end";
    if (idle(prevPhase) && !idle(this.room.phase)) {
      this.gameStartedAt = event.now;
      this.lastRoundNumber = this.room.roundNumber;
      this.queueCatalogUpdate((c) => c.recordGameStarted());
    } else if (this.gameStartedAt !== null) {
      this.lastRoundNumber = Math.max(this.lastRoundNumber, prevRoundNumber, this.room.roundNumber);
      if (this.room.phase === "end") {
        const endedAt = event.now;
        const durationMs = Math.max(0, endedAt - this.gameStartedAt);
        const rounds = this.lastRoundNumber;
        this.gameStartedAt = null;
        this.lastRoundNumber = 0;
        this.queueCatalogUpdate((c) => c.recordGameFinished({ durationMs, rounds, endedAt }));
      } else if (!prevDestroyed && this.room.destroyed) {
        const endedAt = Math.max(this.gameStartedAt, prevEmptySince ?? event.now);
        const durationMs = Math.max(0, endedAt - this.gameStartedAt);
        const rounds = this.lastRoundNumber;
        this.gameStartedAt = null;
        this.lastRoundNumber = 0;
        this.queueCatalogUpdate((c) => c.recordGameFinished({ durationMs, rounds, endedAt }));
      }
    }

    for (const { deviceId, code } of result.errors) {
      for (const conn of this.connectionsOf(deviceId)) sendError(conn, code);
    }
    for (const deviceId of result.kicked) {
      for (const conn of this.connectionsOf(deviceId)) {
        conn.setState(null);
        send(conn, { type: "kicked" });
        conn.close(4403, "kicked");
      }
    }
    if (this.room.destroyed) {
      this.wapLeases.clear();
      for (const conn of this.getConnections()) {
        send(conn, { type: "gone", reason: "closed" });
        conn.close(4410, "closed");
      }
    }
    this.schedule();
    return result;
  }

  private queueCatalogUpdate(fn: (catalog: DurableObjectStub<Catalog>) => Promise<void>) {
    if (!this.env.Catalog) return;
    const catalog = this.env.Catalog.get(this.env.Catalog.idFromName("default"));
    this.ctx.waitUntil(fn(catalog).catch(() => {}));
  }

  /** Événement d'horloge : fait avancer les minuteurs puis diffuse l'état. */
  tick() {
    if (!this.room) return;
    const now = this.now();
    for (const [deviceId, expiresAt] of [...this.wapLeases.entries()]) {
      if (now >= expiresAt) {
        this.wapLeases.delete(deviceId);
        this.apply({ type: "disconnect", now, deviceId });
      }
    }
    if (!this.room || this.room.destroyed) return;
    this.apply({ type: "tick", now: this.now() });
    this.broadcastState();
  }

  broadcastState() {
    const room = this.room;
    if (!room || room.destroyed) return;
    const now = this.now();
    for (const conn of this.getConnections<ConnState>()) {
      const deviceId = conn.state?.deviceId;
      if (deviceId) send(conn, { type: "state", state: toPublicState(room, deviceId, now, this.deps.deck) });
    }
  }

  private *connectionsOf(deviceId: string) {
    for (const conn of this.getConnections<ConnState>()) if (conn.state?.deviceId === deviceId) yield conn;
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const candidates: number[] = [];
    const deadline = this.room ? nextDeadline(this.room) : null;
    if (deadline !== null) candidates.push(deadline);
    for (const expiresAt of this.wapLeases.values()) candidates.push(expiresAt);
    if (candidates.length === 0) return;
    this.timer = setTimeout(() => this.tick(), Math.max(0, Math.min(...candidates) - this.now()) + 10);
  }
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join("");
}

function equalConstantTime(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i]! ^ bb[i]!;
  return diff === 0;
}

async function handleAdminApi(request: Request, env: WorkerEnv, subPath: string): Promise<Response> {
  const catalog = env.Catalog.get(env.Catalog.idFromName("default"));
  const headers = { "X-Robots-Tag": "noindex" };

  if (subPath === "/questions" && request.method === "GET") {
    const [removedIds, stats] = await Promise.all([catalog.getRemovedIds(), catalog.getStats()]);
    return Response.json({ questions: DECK, removedIds, stats }, { headers });
  }

  if (subPath === "/stats" && request.method === "GET") {
    const stats = await catalog.getStats();
    return Response.json({ stats }, { headers });
  }

  if (subPath === "/questions/restore-all" && request.method === "POST") {
    const removedIds = await catalog.restoreAll();
    return Response.json({ removedIds }, { headers });
  }

  const qMatch = subPath.match(/^\/questions\/([^/]+)$/);
  if (qMatch && request.method === "PATCH") {
    const id = decodeURIComponent(qMatch[1]!);
    if (!DECK_IDS.has(id)) return Response.json({ error: "not_found" }, { status: 404, headers });
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "invalid_body" }, { status: 400, headers });
    }
    const removed = typeof (body as { removed?: unknown })?.removed === "boolean"
      ? (body as { removed: boolean }).removed
      : null;
    if (removed === null) return Response.json({ error: "invalid_body" }, { status: 400, headers });
    const removedIds = await catalog.setRemoved(id, removed);
    return Response.json({ removedIds }, { headers });
  }

  return Response.json({ error: "not_found" }, { status: 404, headers });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Administration :
    // 1) /api/admin/questions* et /api/admin/stats protégés par Cloudflare Access (Cf-Access-Jwt-Assertion, comme kata.lo2k.net)
    // 2) /api/admin/<ADMIN_KEY>/* protégé par URL directe secrète (sans login)
    if (url.pathname.startsWith("/api/admin/")) {
      if (
        url.pathname === "/api/admin/questions" ||
        url.pathname.startsWith("/api/admin/questions/") ||
        url.pathname === "/api/admin/stats"
      ) {
        const accessConfigured = Boolean(env.ACCESS_TEAM?.trim() && env.ACCESS_AUD?.trim() && env.ACCESS_EMAIL?.trim());
        if (!accessConfigured) return Response.json({ error: "not_found" }, { status: 404 });
        if (!(await verifyAccessJwt(request, env))) return Response.json({ error: "forbidden" }, { status: 403 });
        return handleAdminApi(request, env, url.pathname.slice("/api/admin".length));
      }

      const secret = env.ADMIN_KEY?.trim();
      const match = url.pathname.match(/^\/api\/admin\/([^/]+)(\/.*)$/);
      if (!secret || !match || !equalConstantTime(decodeURIComponent(match[1]!), secret)) {
        return Response.json({ error: "not_found" }, { status: 404 });
      }
      return handleAdminApi(request, env, match[2]!);
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      const wanted = ((await request.json().catch(() => null)) as { game?: unknown } | null)?.game;
      const game = isGame(wanted) ? wanted : "questions";
      for (let attempt = 0; attempt < 20; attempt++) {
        const code = randomCode();
        const stub = await getServerByName(env.Room, code);
        if (await stub.claim(game)) {
          if (env.Catalog) {
            const p = env.Catalog.get(env.Catalog.idFromName("default")).recordRoomCreated().catch(() => {});
            if (ctx) ctx.waitUntil(p);
            else await p;
          }
          return Response.json({ code }, { status: 201 });
        }
      }
      return Response.json({ error: "no_code_available" }, { status: 503 });
    }

    const roomMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)$/);
    if (roomMatch && request.method === "GET") {
      const code = roomMatch[1]!.toUpperCase();
      if (!ROOM_CODE_PATTERN.test(code)) return Response.json({ exists: false }, { status: 404 });
      const stub = await getServerByName(env.Room, code);
      const exists = await stub.exists();
      return Response.json({ exists }, { status: exists ? 200 : 404 });
    }

    if (url.pathname === "/wap" || url.pathname.startsWith("/wap/")) {
      return handleWapRequest(request, url, {
        randomCode,
        getRoom: (code) => getServerByName(env.Room, code),
        onRoomCreated: async () => {
          if (!env.Catalog) return;
          const p = env.Catalog.get(env.Catalog.idFromName("default")).recordRoomCreated().catch(() => {});
          if (ctx) ctx.waitUntil(p);
          else await p;
        },
      });
    }

    const partyMatch = url.pathname.match(/^\/parties\/room\/([^/]+)/);
    if (partyMatch && !ROOM_CODE_PATTERN.test(partyMatch[1]!)) {
      return new Response("Not found", { status: 404 });
    }

    return (await routePartykitRequest(request, env)) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
