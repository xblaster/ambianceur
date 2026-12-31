// Blind test en salle : logique pure, appelée par game.ts.
// Le serveur choisit le morceau ; l'appareil de l'hôte cherche l'extrait et joue le son (enceinte de la soirée).
import { buildDeck } from "./blind/deck.js";
import { SONGS, type Song } from "./blind/songs.js";
import { BLIND_THEMES } from "./blind/themes";
import type { Deps, PlayerState, RoomState } from "./game";
import {
  BLIND_TIMES,
  type BlindLevel,
  type BlindSettings,
  type ClientMessage,
  type ErrorCode,
  type PublicBlind,
} from "./protocol";

export interface BlindState {
  settings: BlindSettings;
  /** Morceaux de la partie, avec des remplaçants à la fin pour les extraits introuvables. */
  deck: string[];
  next: number;
  round: number;
  token: number;
  misses: number;
  step: PublicBlind["step"];
  songId: string;
  options: { label: string; sub: string }[];
  correct: number;
  audioUrl: string | null;
  deadline: number | null;
  /** Temps de jeu restant pendant qu'un joueur qui a buzzé répond. */
  remainingMs: number;
  answers: Record<string, { choice: number; points: number }>;
  buzzer: string | null;
  locked: string[];
  gains: Record<string, number>;
  scores: Record<string, number>;
}

export const DEFAULT_BLIND: BlindSettings = { theme: "tout", level: "melange", mode: "choix", rounds: 10 };

const SAMPLE = 70;
const SPARES = 12;
const byId = /* @__PURE__ */ new Map(/* @__PURE__ */ SONGS.map((s) => [s.id, s]));
const decadeOf = (year: number) => (year < 1960 ? 1950 : Math.floor(year / 10) * 10);
const levelOk = (s: Song, level: BlindLevel) =>
  s.kind !== "chanson" || level === "melange" || s.level === (level === "tubes" ? 1 : 2);

export function blindPool({ theme, level }: Pick<BlindSettings, "theme" | "level">): Song[] {
  const t = BLIND_THEMES.find((x) => x.id === theme) ?? BLIND_THEMES[0]!;
  return SONGS.filter((s) => {
    if (t.tag) return !!s.tags?.includes(t.tag);
    if (t.kind !== "tout" && (t.kind === "chanson") !== (s.kind === "chanson")) return false;
    return levelOk(s, level) && t.decades.includes(decadeOf(s.year)) && (t.origin === "all" || s.origin === t.origin);
  });
}

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const labelOf = (s: Song) => (s.work ? { label: s.work, sub: "" } : { label: s.title, sub: s.artist });

/** Trois leurres crédibles : même type, même langue si possible, époque proche, jamais le même artiste ni la même œuvre. */
export function pickOptions(song: Song, random: () => number): { options: BlindState["options"]; correct: number } {
  const screen = song.kind !== "chanson";
  const seen = new Set([screen ? song.work! : song.artist]);
  const ranked = SONGS.filter((s) => (s.kind !== "chanson") === screen)
    .map((s) => {
      const sameTag = screen && song.tags?.some((t) => s.tags?.includes(t));
      const far = Math.abs(s.year - song.year);
      return { s, cost: far + (s.origin === song.origin ? 0 : 25) + (screen && !sameTag ? 15 : 0) + random() * 12 };
    })
    .sort((a, b) => a.cost - b.cost);
  const decoys: Song[] = [];
  for (const { s } of ranked) {
    const who = screen ? s.work! : s.artist;
    if (seen.has(who) || (!screen && s.title === song.title)) continue;
    seen.add(who);
    decoys.push(s);
    if (decoys.length === 3) break;
  }
  const all = shuffle([song, ...decoys], random);
  return { options: all.map(labelOf), correct: all.indexOf(song) };
}

const connected = (s: RoomState) => s.players.filter((p) => p.connections > 0);

export function startBlind(s: RoomState, now: number, deps: Deps) {
  const settings = s.blindSettings;
  const pool = blindPool(settings);
  const used = new Set(s.usedSongIds);
  let fresh = pool.filter((x) => !used.has(x.id));
  // Thème épuisé dans cette salle : ses morceaux redeviennent disponibles.
  if (fresh.length < settings.rounds) {
    const ids = new Set(pool.map((x) => x.id));
    s.usedSongIds = s.usedSongIds.filter((id) => !ids.has(id));
    fresh = pool;
  }
  // Ordonner tout le catalogue est inutilement coûteux : un échantillon suffit.
  const deck = buildDeck(shuffle(fresh, deps.random).slice(0, SAMPLE), s.usedSongIds, byId, deps.random);
  s.blind = {
    settings: { ...settings, rounds: Math.min(settings.rounds, deck.length) },
    deck: deck.slice(0, settings.rounds + SPARES),
    next: 0,
    round: 0,
    token: 0,
    misses: 0,
    step: "loading",
    songId: "",
    options: [],
    correct: 0,
    audioUrl: null,
    deadline: null,
    remainingMs: 0,
    answers: {},
    buzzer: null,
    locked: [],
    gains: {},
    scores: {},
  };
  s.phase = "play";
  openSong(s, s.blind, now, deps, true);
}

function finish(s: RoomState) {
  s.phase = "end";
  s.endDeadline = null;
  s.paused = false;
}

function openSong(s: RoomState, b: BlindState, now: number, deps: Deps, newRound: boolean) {
  const id = b.deck[b.next];
  if (!id || (newRound && b.round >= b.settings.rounds)) return finish(s);
  b.next += 1;
  if (newRound) b.round += 1;
  s.roundNumber = b.round;
  s.paused = false;
  s.usedSongIds = [...s.usedSongIds.filter((x) => x !== id), id];
  const { options, correct } = pickOptions(byId.get(id)!, deps.random);
  Object.assign(b, {
    songId: id,
    token: b.token + 1,
    step: "loading",
    options,
    correct,
    audioUrl: null,
    deadline: now + BLIND_TIMES.loadingMs,
    remainingMs: BLIND_TIMES.playMs,
    answers: {},
    buzzer: null,
    locked: [],
    gains: {},
  } satisfies Partial<BlindState>);
}

function missing(s: RoomState, b: BlindState, now: number, deps: Deps) {
  b.misses += 1;
  if (b.misses >= BLIND_TIMES.maxMisses) {
    s.notice = { kind: "no_sound", at: now };
    return finish(s);
  }
  openSong(s, b, now, deps, false);
}

function reveal(b: BlindState, now: number) {
  for (const [deviceId, a] of Object.entries(b.answers)) if (a.points > 0) b.gains[deviceId] = a.points;
  for (const [deviceId, points] of Object.entries(b.gains)) b.scores[deviceId] = (b.scores[deviceId] ?? 0) + points;
  b.step = "reveal";
  b.buzzer = null;
  b.deadline = now + BLIND_TIMES.revealMs;
}

/** Fin de manche anticipée : plus personne de connecté ne peut encore répondre. */
export function settleBlind(s: RoomState, now: number) {
  const b = s.blind;
  if (!b || s.phase !== "play") return;
  // Le joueur qui avait buzzé est parti : la musique reprend.
  if (b.step === "buzzed" && !connected(s).some((p) => p.deviceId === b.buzzer)) {
    b.buzzer = null;
    b.step = "playing";
    b.deadline = now + b.remainingMs;
  }
  if (b.step !== "playing") return;
  const here = connected(s);
  if (here.length === 0) return;
  const waiting =
    b.settings.mode === "choix"
      ? here.filter((p) => !b.answers[p.deviceId])
      : here.filter((p) => p.deviceId !== s.hostDeviceId && !b.locked.includes(p.deviceId));
  if (waiting.length === 0) reveal(b, now);
}

export function tickBlind(s: RoomState, now: number, deps: Deps) {
  const b = s.blind;
  if (!b || s.phase !== "play" || b.deadline === null || now < b.deadline) return;
  if (b.step === "loading") missing(s, b, now, deps);
  else if (b.step === "playing") reveal(b, now);
  else if (b.step === "reveal") openSong(s, b, now, deps, true);
}

export function skipBlind(s: RoomState, now: number, deps: Deps) {
  const b = s.blind!;
  if (b.step === "reveal") openSong(s, b, now, deps, true);
  else if (b.step === "loading") openSong(s, b, now, deps, false);
  else {
    b.answers = {};
    reveal(b, now);
  }
}

/** Arrêt par l'hôte : le classement s'affiche si au moins une manche a compté. */
export function stopBlind(s: RoomState): boolean {
  if (Object.keys(s.blind!.scores).length === 0) return false;
  finish(s);
  return true;
}

export function handleBlind(
  s: RoomState,
  player: PlayerState,
  m: ClientMessage,
  now: number,
  deps: Deps,
): ErrorCode | null {
  const b = s.blind;
  if (!b || s.phase !== "play") return "wrong_phase";
  const isHost = s.hostDeviceId === player.deviceId;
  // Message parti pour un morceau déjà remplacé : sans effet, ce n'est pas une erreur du joueur.
  if ("token" in m && m.token !== b.token) return null;

  switch (m.type) {
    case "blindReady":
      if (b.step !== "loading") return null;
      b.step = "playing";
      b.audioUrl = m.url;
      b.misses = 0;
      b.deadline = now + b.remainingMs;
      return null;

    case "blindMissing":
      if (b.step === "loading") missing(s, b, now, deps);
      return null;

    case "blindAnswer": {
      if (b.settings.mode !== "choix") return "wrong_phase";
      if (b.step !== "playing" || b.answers[player.deviceId]) return null;
      const left = Math.max(0, b.deadline! - now) / BLIND_TIMES.playMs;
      const points = m.choice === b.correct ? 10 + Math.round(10 * left) : 0;
      b.answers[player.deviceId] = { choice: m.choice, points };
      settleBlind(s, now);
      return null;
    }

    case "buzz":
      if (b.settings.mode !== "buzzer") return "wrong_phase";
      if (isHost || b.step !== "playing" || b.locked.includes(player.deviceId)) return null;
      b.step = "buzzed";
      b.buzzer = player.deviceId;
      b.remainingMs = Math.max(5_000, b.deadline! - now);
      b.deadline = null;
      return null;

    case "judge":
      if (b.step !== "buzzed" || !b.buzzer) return "wrong_phase";
      if (m.correct) {
        b.gains[b.buzzer] = 10;
        reveal(b, now);
      } else {
        b.locked.push(b.buzzer);
        b.buzzer = null;
        b.step = "playing";
        b.deadline = now + b.remainingMs;
        settleBlind(s, now);
      }
      return null;
  }
  return "wrong_phase";
}

export function publicBlind(s: RoomState, deviceId: string): PublicBlind | null {
  const b = s.blind;
  if (!b) return null;
  const song = byId.get(b.songId)!;
  const isHost = s.hostDeviceId === deviceId;
  const revealed = b.step === "reveal" || s.phase === "end";
  const ids = (list: string[]) => s.players.filter((p) => list.includes(p.deviceId)).map((p) => p.id);
  return {
    step: b.step,
    mode: b.settings.mode,
    round: b.round,
    total: b.settings.rounds,
    token: b.token,
    guess: song.work ? "oeuvre" : "chanson",
    options: b.settings.mode === "choix" && b.step !== "loading" ? b.options : [],
    audioUrl: b.audioUrl,
    deadline: b.deadline,
    answeredIds: ids(Object.keys(b.answers)),
    buzzerId: s.players.find((p) => p.deviceId === b.buzzer)?.id ?? null,
    lockedIds: ids(b.locked),
    answer:
      revealed || (isHost && b.step === "buzzed")
        ? { title: song.title, artist: song.artist, year: song.year, ...(song.work ? { work: song.work } : {}) }
        : null,
    correct: revealed && b.settings.mode === "choix" ? b.correct : null,
    gains: revealed
      ? s.players.filter((p) => b.gains[p.deviceId]).map((p) => ({ playerId: p.id, points: b.gains[p.deviceId]! }))
      : [],
    scores: s.players
      .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, points: b.scores[p.deviceId] ?? 0 }))
      .sort((x, y) => y.points - x.points || x.pseudo.localeCompare(y.pseudo, "fr")),
    yourChoice: b.answers[deviceId]?.choice ?? null,
    search:
      isHost && b.step === "loading"
        ? { id: song.id, title: song.title, artist: song.artist, year: song.year, ...(song.key ? { key: song.key } : {}) }
        : null,
  };
}
