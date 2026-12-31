// Undercover : logique pure, appelée par game.ts.
// Les civils partagent un mot, l'Undercover en a un proche sans le savoir, Mister White n'en a aucun.
import type { Deps, PlayerState, RoomState } from "./game";
import {
  UNDERCOVER_LIMITS,
  type ClientMessage,
  type ErrorCode,
  type PublicUndercover,
  type UndercoverRole,
  type UndercoverSettings,
} from "./protocol";
import { WORD_PAIRS } from "./words";

interface Seat {
  deviceId: string;
  id: string;
  pseudo: string;
  avatar: string;
  role: UndercoverRole;
  out: boolean;
  clues: string[];
}

export interface UndercoverState {
  civilWord: string;
  undercoverWord: string;
  /** Dans l'ordre de parole. */
  seats: Seat[];
  step: PublicUndercover["step"];
  turn: number;
  /** Appareils ayant déjà parlé pendant ce tour. */
  spoken: string[];
  votes: Record<string, string>;
  candidates: string[];
  revote: boolean;
  lastVote: PublicUndercover["lastVote"];
  deadline: number | null;
  result: PublicUndercover["result"];
}

export const DEFAULT_UNDERCOVER: UndercoverSettings = { undercovers: 0, white: true };

/** Rôles distribués : toujours plus de civils que d'intrus. */
export function undercoverRoles(players: number, settings: UndercoverSettings): Record<UndercoverRole, number> {
  const max = Math.max(1, Math.floor((players - 1) / 2));
  const wanted = settings.undercovers || Math.max(1, Math.round(players / 5));
  // Mister White demande au moins 5 joueurs : avec deux intrus sur quatre, les civils n'auraient aucune chance.
  const white = settings.white && max >= 2 ? 1 : 0;
  const undercover = Math.min(wanted, max - white);
  return { civil: players - undercover - white, undercover, white };
}

const norm = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(le|la|les|l|un|une|des|du|de la) (?=\S)/, "")
    .replace(/s+\b/g, "");

/** Même mot, sans tenir compte des accents, de l'article ni du pluriel. */
export const sameWord = (a: string, b: string) => norm(a) !== "" && norm(a) === norm(b);

const cleanText = (raw: string, max: number) => [...raw.trim().replace(/\s+/g, " ")].slice(0, max).join("");

const alive = (u: UndercoverState) => u.seats.filter((x) => !x.out);
const isHere = (s: RoomState, deviceId: string) => s.players.some((p) => p.deviceId === deviceId && p.connections > 0);
const speaker = (u: UndercoverState) =>
  u.step === "clues" ? alive(u).find((x) => !u.spoken.includes(x.deviceId)) : undefined;

export function startUndercover(s: RoomState, deps: Deps) {
  const pick = <T>(list: T[]) => list.splice(Math.floor(deps.random() * list.length), 1)[0]!;
  const players = s.players.filter((p) => p.connections > 0);
  const roles = undercoverRoles(players.length, s.undercoverSettings);

  if (s.usedPairs.length >= WORD_PAIRS.length) s.usedPairs = [];
  const index = pick(WORD_PAIRS.map((_, i) => i).filter((i) => !s.usedPairs.includes(i)));
  s.usedPairs.push(index);
  const words = [...WORD_PAIRS[index]!];

  const bag: UndercoverRole[] = (Object.keys(roles) as UndercoverRole[]).flatMap((r) => Array<UndercoverRole>(roles[r]).fill(r));
  const queue = [...players];
  const seats: Seat[] = [];
  while (queue.length) {
    const p = pick(queue);
    seats.push({ deviceId: p.deviceId, id: p.id, pseudo: p.pseudo, avatar: p.avatar, role: pick(bag), out: false, clues: [] });
  }
  s.undercover = {
    civilWord: pick(words),
    undercoverWord: words[0]!,
    seats,
    step: "clues",
    turn: 0,
    spoken: [],
    votes: {},
    candidates: [],
    revote: false,
    lastVote: null,
    deadline: null,
    result: null,
  };
  s.phase = "play";
  s.endDeadline = null;
  openTurn(s, s.undercover);
}

function openTurn(s: RoomState, u: UndercoverState) {
  u.turn += 1;
  s.roundNumber = u.turn;
  u.step = "clues";
  u.spoken = [];
  u.votes = {};
  u.revote = false;
  u.deadline = null;
  // On change de premier joueur à chaque tour ; Mister White n'ouvre jamais, il n'aurait rien pour s'accrocher.
  if (u.turn > 1) u.seats.push(u.seats.shift()!);
  for (let i = 0; i < u.seats.length; i++) {
    const first = u.seats.find((x) => !x.out);
    if (first?.role !== "white") break;
    while (u.seats[0] !== first) u.seats.push(u.seats.shift()!);
    u.seats.push(u.seats.shift()!);
  }
}

function openVote(u: UndercoverState, candidates: string[], revote: boolean) {
  u.step = "vote";
  u.votes = {};
  u.candidates = candidates;
  u.revote = revote;
  u.deadline = null;
}

function closeVote(u: UndercoverState, now: number) {
  const count = new Map<string, number>();
  for (const target of Object.values(u.votes)) count.set(target, (count.get(target) ?? 0) + 1);
  const tally = [...count].map(([playerId, votes]) => ({ playerId, votes })).sort((a, b) => b.votes - a.votes);
  const top = tally.filter((t) => t.votes === tally[0]!.votes).map((t) => t.playerId);
  if (top.length > 1 && !u.revote) {
    u.lastVote = { outId: null, tally, guess: null };
    return openVote(u, top, true);
  }
  const target = top.length === 1 ? u.seats.find((x) => x.id === top[0]) : undefined;
  if (target) target.out = true;
  u.lastVote = { outId: target?.id ?? null, tally, guess: null };
  u.step = "out";
  u.deadline = now + UNDERCOVER_LIMITS.outMs;
}

function finish(s: RoomState, u: UndercoverState, winner: "civils" | "infiltres" | "white") {
  u.result = { winner, civilWord: u.civilWord, undercoverWord: u.undercoverWord };
  u.deadline = null;
  for (const x of u.seats) {
    const points =
      winner === "civils" && x.role === "civil"
        ? 2
        : winner === "white" && x.role === "white"
          ? 6
          : winner === "infiltres" && x.role !== "civil" && !(x.role === "white" && x.out)
            ? 5
            : 0;
    if (points) s.undercoverScores[x.deviceId] = (s.undercoverScores[x.deviceId] ?? 0) + points;
  }
  s.phase = "end";
  s.endDeadline = null;
}

function winnerNow(u: UndercoverState): "civils" | "infiltres" | null {
  const left = alive(u);
  const civils = left.filter((x) => x.role === "civil").length;
  if (civils === left.length) return "civils";
  return civils <= 1 ? "infiltres" : null;
}

function nextTurn(s: RoomState, u: UndercoverState) {
  const winner = winnerNow(u);
  if (winner) finish(s, u, winner);
  else openTurn(s, u);
}

/** Suite après l'annonce d'une élimination. */
function advance(s: RoomState, u: UndercoverState, now: number) {
  const out = u.seats.find((x) => x.id === u.lastVote?.outId);
  if (u.step === "out" && out?.role === "white") {
    u.step = "guess";
    u.deadline = now + UNDERCOVER_LIMITS.guessMs;
    return;
  }
  nextTurn(s, u);
}

/** Passe à la suite dès que plus personne de connecté n'est attendu. */
export function settleUndercover(s: RoomState, now: number) {
  const u = s.undercover;
  if (!u || s.phase !== "play") return;
  if (u.step === "clues" && !speaker(u)) openVote(u, alive(u).map((x) => x.id), false);
  if (u.step !== "vote") return;
  const voters = alive(u).filter((x) => isHere(s, x.deviceId));
  if (voters.length > 0 && voters.every((x) => u.votes[x.deviceId])) closeVote(u, now);
}

/** Joueur exclu par l'hôte : sa place est éliminée et son rôle devient public. */
export function leaveUndercover(s: RoomState, deviceId: string, now: number) {
  const u = s.undercover;
  const seat = u?.seats.find((x) => x.deviceId === deviceId);
  if (!u || !seat || s.phase !== "play") return;
  seat.out = true;
  delete u.votes[deviceId];
  for (const [voter, target] of Object.entries(u.votes)) if (target === seat.id) delete u.votes[voter];
  u.candidates = u.candidates.filter((id) => id !== seat.id);
  if (u.step === "guess" && u.lastVote?.outId === seat.id) return nextTurn(s, u);
  if (u.step === "clues" || u.step === "vote") {
    const winner = winnerNow(u);
    if (winner) return finish(s, u, winner);
    // Second vote réduit à un seul nom : on repart sur un vote ouvert à tous.
    if (u.step === "vote" && u.candidates.length < 2) openVote(u, alive(u).map((x) => x.id), false);
  }
  settleUndercover(s, now);
}

export function tickUndercover(s: RoomState, now: number) {
  const u = s.undercover;
  if (!u || s.phase !== "play" || u.deadline === null || now < u.deadline) return;
  advance(s, u, now);
}

export function skipUndercover(s: RoomState, now: number) {
  const u = s.undercover!;
  if (u.step === "clues") {
    const current = speaker(u);
    if (current) u.spoken.push(current.deviceId);
    settleUndercover(s, now);
  } else if (u.step === "vote") closeVote(u, now);
  else advance(s, u, now);
}

export function handleUndercover(s: RoomState, player: PlayerState, m: ClientMessage, now: number): ErrorCode | null {
  const u = s.undercover;
  if (!u || s.phase !== "play") return "wrong_phase";
  const seat = u.seats.find((x) => x.deviceId === player.deviceId);
  if (!seat) return "wrong_phase";

  switch (m.type) {
    case "clue": {
      if (speaker(u) !== seat) return "wrong_phase";
      const text = cleanText(m.text, UNDERCOVER_LIMITS.clueMax);
      const secret = seat.role === "civil" ? u.civilWord : seat.role === "undercover" ? u.undercoverWord : null;
      if (secret && sameWord(text, secret)) return "invalid_clue";
      if (text) seat.clues.push(text);
      u.spoken.push(seat.deviceId);
      settleUndercover(s, now);
      return null;
    }
    case "accuse":
      if (u.step !== "vote" || seat.out) return "wrong_phase";
      if (m.playerId === seat.id || !u.candidates.includes(m.playerId)) return "invalid_message";
      u.votes[seat.deviceId] = m.playerId;
      settleUndercover(s, now);
      return null;
    case "guess": {
      if (u.step !== "guess" || u.lastVote?.outId !== seat.id) return "wrong_phase";
      const text = cleanText(m.text, UNDERCOVER_LIMITS.guessMax);
      u.lastVote.guess = text;
      if (sameWord(text, u.civilWord)) finish(s, u, "white");
      else nextTurn(s, u);
      return null;
    }
  }
  return "wrong_phase";
}

export function publicUndercover(s: RoomState, deviceId: string): PublicUndercover | null {
  const u = s.undercover;
  if (!u) return null;
  const over = s.phase === "end";
  const me = u.seats.find((x) => x.deviceId === deviceId);
  const total = (role: UndercoverRole) => u.seats.filter((x) => x.role === role).length;
  return {
    step: u.step,
    turn: u.turn,
    seats: u.seats.map((x) => ({
      id: x.id,
      pseudo: x.pseudo,
      avatar: x.avatar,
      out: x.out,
      role: x.out || over ? x.role : null,
      clues: x.clues,
      voted: u.step === "vote" && !!u.votes[x.deviceId],
    })),
    speakerId: speaker(u)?.id ?? null,
    candidateIds: u.step === "vote" ? u.candidates : [],
    revote: u.revote,
    counts: { civil: total("civil"), undercover: total("undercover"), white: total("white") },
    lastVote: u.lastVote,
    deadline: u.deadline,
    result: u.result,
    scores: s.players
      .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, points: s.undercoverScores[p.deviceId] ?? 0 }))
      .sort((a, b) => b.points - a.points || a.pseudo.localeCompare(b.pseudo, "fr")),
    you: {
      playing: !!me,
      word: me?.role === "civil" ? u.civilWord : me?.role === "undercover" ? u.undercoverWord : null,
      isWhite: me?.role === "white",
      out: !!me?.out,
      vote: me ? (u.votes[deviceId] ?? null) : null,
    },
  };
}
