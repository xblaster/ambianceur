// Bluff : logique pure, appelée par game.ts.
// Une question insolite, chacun invente une réponse, puis cherche la vraie parmi les mensonges.
import { BLUFF_CARDS, type BluffCard } from "./bluff-cards";
import type { Deps, PlayerState, RoomState } from "./game";
import { BLUFF, type ClientMessage, type ErrorCode, type PublicBluff } from "./protocol";
import { sameWord } from "./undercover";

export { BLUFF_CARDS };

interface Option {
  text: string;
  truth: boolean;
  authors: string[];
}

export interface BluffState {
  round: number;
  total: number;
  step: PublicBluff["step"];
  card: number;
  lies: Record<string, string>;
  options: Option[];
  picks: Record<string, number>;
  /** Combien de fois le mensonge de chacun a été montré : départage les grands groupes. */
  shown: Record<string, number>;
  gains: Record<string, number>;
  scores: Record<string, number>;
  deadline: number | null;
}

const squash = (t: string) => t.replace(/(\d)[\s.]+(?=\d)/g, "$1");
const same = (a: string, b: string) => sameWord(squash(a), squash(b));
export const isTruth = (card: BluffCard, text: string) => [card.truth, ...(card.also ?? [])].some((t) => same(t, text));

function shuffle<T>(list: T[], deps: Deps): T[] {
  const bag = [...list];
  const out: T[] = [];
  while (bag.length) out.push(bag.splice(Math.floor(deps.random() * bag.length), 1)[0]!);
  return out;
}

export function startBluff(s: RoomState, now: number, deps: Deps) {
  s.bluff = {
    round: 0,
    total: BLUFF.rounds,
    step: "write",
    card: 0,
    lies: {},
    options: [],
    picks: {},
    shown: {},
    gains: {},
    scores: {},
    deadline: null,
  };
  s.phase = "play";
  openRound(s, s.bluff, now, deps);
}

function finish(s: RoomState) {
  s.phase = "end";
  s.endDeadline = null;
  s.paused = false;
}

function openRound(s: RoomState, b: BluffState, now: number, deps: Deps) {
  if (b.round >= b.total) return finish(s);
  if (s.usedBluffs.length >= BLUFF_CARDS.length) s.usedBluffs = [];
  const free = BLUFF_CARDS.map((_, i) => i).filter((i) => !s.usedBluffs.includes(i));
  b.card = free[Math.floor(deps.random() * free.length)]!;
  s.usedBluffs.push(b.card);
  b.round += 1;
  s.roundNumber = b.round;
  s.paused = false;
  Object.assign(b, {
    step: "write",
    lies: {},
    options: [],
    picks: {},
    gains: {},
    deadline: now + BLUFF.writeMs,
  } satisfies Partial<BluffState>);
}

function openVote(b: BluffState, now: number, deps: Deps) {
  const card = BLUFF_CARDS[b.card]!;
  const lies: Option[] = [];
  for (const [device, text] of Object.entries(b.lies)) {
    const twin = lies.find((o) => same(o.text, text));
    if (twin) twin.authors.push(device);
    else lies.push({ text, truth: false, authors: [device] });
  }
  // Grand groupe : on montre d'abord ceux qu'on a le moins vus.
  const seen = (o: Option) => Math.min(...o.authors.map((d) => b.shown[d] ?? 0));
  const kept = shuffle(lies, deps)
    .sort((x, y) => seen(x) - seen(y))
    .slice(0, BLUFF.maxLies);
  for (const o of kept) for (const d of o.authors) b.shown[d] = (b.shown[d] ?? 0) + 1;
  for (const text of shuffle([...card.decoys], deps)) {
    if (kept.length >= BLUFF.minLies) break;
    if (!kept.some((o) => same(o.text, text))) kept.push({ text, truth: false, authors: [] });
  }
  b.options = shuffle([...kept, { text: card.truth, truth: true, authors: [] }], deps);
  b.step = "vote";
  b.deadline = now + BLUFF.voteMs;
}

function reveal(b: BluffState, now: number) {
  const add = (d: string, n: number) => (b.gains[d] = (b.gains[d] ?? 0) + n);
  for (const [device, choice] of Object.entries(b.picks)) {
    const option = b.options[choice]!;
    if (option.truth) add(device, BLUFF.truthPoints);
    for (const author of option.authors) add(author, BLUFF.foolPoints);
  }
  for (const [d, n] of Object.entries(b.gains)) b.scores[d] = (b.scores[d] ?? 0) + n;
  b.step = "reveal";
  b.deadline = now + BLUFF.revealMs;
}

export function settleBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play" || b.step === "reveal") return;
  const done: Record<string, unknown> = b.step === "write" ? b.lies : b.picks;
  if (Object.keys(done).length === 0) return;
  if (s.players.some((p) => p.connections > 0 && done[p.deviceId] === undefined)) return;
  if (b.step === "write") openVote(b, now, deps);
  else reveal(b, now);
}

export function leaveBluff(s: RoomState, deviceId: string, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play") return;
  if (b.step === "write") delete b.lies[deviceId];
  if (b.step === "vote") delete b.picks[deviceId];
  settleBluff(s, now, deps);
}

export function tickBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play" || b.deadline === null || now < b.deadline) return;
  skipBluff(s, now, deps);
}

export function skipBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff!;
  if (b.step === "write") openVote(b, now, deps);
  else if (b.step === "vote") reveal(b, now);
  else openRound(s, b, now, deps);
}

export function stopBluff(s: RoomState): boolean {
  if (Object.keys(s.bluff!.scores).length === 0) return false;
  finish(s);
  return true;
}

export function handleBluff(s: RoomState, player: PlayerState, m: ClientMessage, now: number, deps: Deps): ErrorCode | null {
  const b = s.bluff;
  if (!b || s.phase !== "play") return "wrong_phase";
  if (m.type === "lie") {
    if (b.step !== "write") return "wrong_phase";
    const text = [...m.text.trim().replace(/\s+/g, " ")].slice(0, BLUFF.lieMax).join("");
    if (text === "") return "invalid_message";
    if (isTruth(BLUFF_CARDS[b.card]!, text)) return "too_true";
    b.lies[player.deviceId] = text.charAt(0).toUpperCase() + text.slice(1);
  } else if (m.type === "pick") {
    if (b.step !== "vote") return "wrong_phase";
    const option = b.options[m.choice];
    if (!option || option.authors.includes(player.deviceId)) return "invalid_message";
    b.picks[player.deviceId] = m.choice;
  } else return "wrong_phase";
  settleBluff(s, now, deps);
  return null;
}

export function publicBluff(s: RoomState, deviceId: string): PublicBluff | null {
  const b = s.bluff;
  if (!b) return null;
  const done: Record<string, unknown> = b.step === "write" ? b.lies : b.picks;
  const ids = (devices: string[]) => s.players.filter((p) => devices.includes(p.deviceId)).map((p) => p.id);
  const mine = b.options.findIndex((o) => o.authors.includes(deviceId));
  return {
    step: b.step,
    round: b.round,
    total: b.total,
    question: BLUFF_CARDS[b.card]!.text,
    deadline: b.deadline,
    doneIds: ids(Object.keys(done)),
    options: b.options.map((o) => o.text),
    yourLie: b.lies[deviceId] ?? null,
    yourOption: mine < 0 ? null : mine,
    yourPick: b.picks[deviceId] ?? null,
    results:
      b.step === "reveal"
        ? b.options.map((o, i) => ({
            text: o.text,
            truth: o.truth,
            authorIds: ids(o.authors),
            voterIds: ids(Object.keys(b.picks).filter((d) => b.picks[d] === i)),
          }))
        : [],
    gains: s.players.filter((p) => b.gains[p.deviceId]).map((p) => ({ playerId: p.id, points: b.gains[p.deviceId]! })),
    scores: s.players
      .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, points: b.scores[p.deviceId] ?? 0 }))
      .sort((x, y) => y.points - x.points || x.pseudo.localeCompare(y.pseudo, "fr")),
  };
}
