// Longueur d'onde : logique pure, appelée par game.ts.
// Le guide voit une cible entre deux extrêmes et donne un indice ; les autres placent leur curseur.
import type { Deps, PlayerState, RoomState } from "./game";
import { WAVE, type ClientMessage, type ErrorCode, type PublicWave } from "./protocol";

export const WAVE_CARDS: readonly (readonly [string, string])[] = [
  ["Froid", "Chaud"],
  ["Pas cher", "Hors de prix"],
  ["Facile à faire", "Très difficile"],
  ["Mauvais", "Délicieux"],
  ["Inutile", "Indispensable"],
  ["Ringard", "Branché"],
  ["Silencieux", "Assourdissant"],
  ["Petit", "Gigantesque"],
  ["Lent", "Rapide"],
  ["Ennuyeux", "Passionnant"],
  ["Sans danger", "Très risqué"],
  ["Triste", "Hilarant"],
  ["Pour les enfants", "Pour les adultes"],
  ["Sous-estimé", "Surestimé"],
  ["Mauvais cadeau", "Cadeau parfait"],
  ["Film nul", "Chef-d'œuvre"],
  ["Peu connu", "Mondialement célèbre"],
  ["Détente", "Stress total"],
  ["Se mange proprement", "En met partout"],
  ["Sent bon", "Sent mauvais"],
  ["Léger", "Lourd"],
  ["Mou", "Dur"],
  ["Matin", "Nuit"],
  ["Pas romantique", "Très romantique"],
  ["Acceptable au bureau", "Renvoi immédiat"],
  ["Petite bêtise", "Crime"],
  ["Animal mignon", "Animal effrayant"],
  ["Mauvaise habitude", "Bonne habitude"],
  ["Se fait seul", "Se fait en groupe"],
  ["Chanson pénible", "Chanson culte"],
  ["Démodé", "Intemporel"],
  ["Fait maigrir", "Fait grossir"],
  ["Discret", "Tape-à-l'œil"],
  ["Corvée", "Plaisir"],
  ["Vite oublié", "Inoubliable"],
  ["Normal", "Bizarre"],
  ["Fragile", "Incassable"],
  ["Simple comme bonjour", "Incompréhensible"],
  ["Tue l'ambiance", "Met le feu à la soirée"],
  ["Vacances ratées", "Vacances de rêve"],
  ["Métier tranquille", "Métier épuisant"],
  ["Pas grave", "Impardonnable"],
  ["Sec", "Trempé"],
  ["Naturel", "Artificiel"],
  ["Rare", "Partout"],
  ["Mauvais pour la santé", "Bon pour la santé"],
  ["Se dit à table", "Ne se dit pas à table"],
  ["Raisonnable", "Complètement fou"],
  ["Doux", "Très épicé"],
  ["Ça s'apprend", "C'est un don"],
];

export interface WaveState {
  /** Ordre des guides (appareils). */
  order: string[];
  turn: number;
  round: number;
  total: number;
  step: PublicWave["step"];
  guide: string;
  card: number;
  target: number;
  clue: string;
  guesses: Record<string, number>;
  gains: Record<string, number>;
  scores: Record<string, number>;
  deadline: number | null;
}

export const wavePoints = (target: number, value: number): number => {
  const gap = Math.abs(target - value);
  return WAVE.bands.find((b) => gap <= b.within)?.points ?? 0;
};

const here = (s: RoomState, deviceId: string) => s.players.some((p) => p.deviceId === deviceId && p.connections > 0);

function drawCard(s: RoomState, w: WaveState, deps: Deps) {
  if (s.usedCards.length >= WAVE_CARDS.length) s.usedCards = [];
  const free = WAVE_CARDS.map((_, i) => i).filter((i) => !s.usedCards.includes(i));
  w.card = free[Math.floor(deps.random() * free.length)]!;
  s.usedCards.push(w.card);
  w.target = 5 + Math.floor(deps.random() * 91);
}

export function startWave(s: RoomState, deps: Deps) {
  const queue = s.players.filter((p) => p.connections > 0).map((p) => p.deviceId);
  const order: string[] = [];
  while (queue.length) order.push(queue.splice(Math.floor(deps.random() * queue.length), 1)[0]!);
  s.wave = {
    order,
    turn: 0,
    round: 0,
    // Petit groupe : chacun guide deux fois. Grand groupe : dix manches suffisent.
    total: Math.min(WAVE.maxRounds, order.length <= 4 ? order.length * 2 : order.length),
    step: "clue",
    guide: "",
    card: 0,
    target: 50,
    clue: "",
    guesses: {},
    gains: {},
    scores: {},
    deadline: null,
  };
  s.phase = "play";
  openRound(s, s.wave, deps, true);
}

function finish(s: RoomState) {
  s.phase = "end";
  s.endDeadline = null;
  s.paused = false;
}

function openRound(s: RoomState, w: WaveState, deps: Deps, counts: boolean) {
  if (counts && w.round >= w.total) return finish(s);
  if (counts) w.round += 1;
  s.roundNumber = w.round;
  s.paused = false;
  // Prochain guide présent ; un absent retrouvera son tour plus tard.
  for (let i = 0; i < w.order.length; i++) {
    w.guide = w.order[w.turn++ % w.order.length]!;
    if (here(s, w.guide)) break;
  }
  Object.assign(w, { step: "clue", clue: "", guesses: {}, gains: {}, deadline: null } satisfies Partial<WaveState>);
  drawCard(s, w, deps);
}

function reveal(w: WaveState, now: number) {
  const points = Object.entries(w.guesses).map(([d, value]) => [d, wavePoints(w.target, value)] as const);
  for (const [d, n] of points) w.gains[d] = n;
  // Le guide marque la moyenne du groupe : il a intérêt à être compris de tous.
  if (points.length) w.gains[w.guide] = Math.round(points.reduce((sum, [, n]) => sum + n, 0) / points.length);
  for (const [d, n] of Object.entries(w.gains)) w.scores[d] = (w.scores[d] ?? 0) + n;
  w.step = "reveal";
  w.deadline = now + WAVE.revealMs;
}

export function settleWave(s: RoomState, now: number) {
  const w = s.wave;
  if (!w || s.phase !== "play" || w.step !== "guess") return;
  const waiting = s.players.filter((p) => p.connections > 0 && p.deviceId !== w.guide && w.guesses[p.deviceId] === undefined);
  if (waiting.length === 0 && Object.keys(w.guesses).length > 0) reveal(w, now);
}

/** Joueur exclu : s'il guidait, on passe au guide suivant sans compter la manche. */
export function leaveWave(s: RoomState, deviceId: string, now: number, deps: Deps) {
  const w = s.wave;
  if (!w || s.phase !== "play") return;
  w.order = w.order.filter((d) => d !== deviceId);
  delete w.guesses[deviceId];
  if (w.order.length === 0) return finish(s);
  if (w.guide === deviceId && w.step !== "reveal") openRound(s, w, deps, false);
  else settleWave(s, now);
}

export function tickWave(s: RoomState, now: number, deps: Deps) {
  const w = s.wave;
  if (!w || s.phase !== "play" || w.deadline === null || now < w.deadline) return;
  if (w.step === "guess") reveal(w, now);
  else openRound(s, w, deps, true);
}

export function skipWave(s: RoomState, now: number, deps: Deps) {
  const w = s.wave!;
  if (w.step === "guess") reveal(w, now);
  else openRound(s, w, deps, w.step === "reveal");
}

export function stopWave(s: RoomState): boolean {
  if (Object.keys(s.wave!.scores).length === 0) return false;
  finish(s);
  return true;
}

export function handleWave(s: RoomState, player: PlayerState, m: ClientMessage, now: number, deps: Deps): ErrorCode | null {
  const w = s.wave;
  if (!w || s.phase !== "play") return "wrong_phase";
  const isGuide = w.guide === player.deviceId;
  switch (m.type) {
    case "newCard":
      if (!isGuide || w.step !== "clue") return "wrong_phase";
      drawCard(s, w, deps);
      return null;
    case "clue":
      if (!isGuide || w.step !== "clue") return "wrong_phase";
      w.clue = [...m.text.trim().replace(/\s+/g, " ")].slice(0, WAVE.clueMax).join("");
      w.step = "guess";
      w.deadline = now + WAVE.guessMs;
      return null;
    case "place":
      if (isGuide || w.step !== "guess") return "wrong_phase";
      w.guesses[player.deviceId] = m.value;
      settleWave(s, now);
      return null;
  }
  return "wrong_phase";
}

export function publicWave(s: RoomState, deviceId: string): PublicWave | null {
  const w = s.wave;
  if (!w) return null;
  const shown = w.step === "reveal" || s.phase === "end";
  const [left, right] = WAVE_CARDS[w.card]!;
  const seen = s.players.filter((p) => w.guesses[p.deviceId] !== undefined);
  return {
    step: w.step,
    round: w.round,
    total: w.total,
    left,
    right,
    clue: w.clue,
    guideId: s.players.find((p) => p.deviceId === w.guide)?.id ?? null,
    target: shown || w.guide === deviceId ? w.target : null,
    deadline: w.deadline,
    placedIds: seen.map((p) => p.id),
    guesses: shown ? seen.map((p) => ({ playerId: p.id, value: w.guesses[p.deviceId]! })) : [],
    gains: shown
      ? s.players.filter((p) => w.gains[p.deviceId]).map((p) => ({ playerId: p.id, points: w.gains[p.deviceId]! }))
      : [],
    scores: s.players
      .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, points: w.scores[p.deviceId] ?? 0 }))
      .sort((a, b) => b.points - a.points || a.pseudo.localeCompare(b.pseudo, "fr")),
    yourValue: w.guesses[deviceId] ?? null,
  };
}
