// Logique de salle pure (design D5/D6/D10) : aucun accès réseau, horloge ni hasard implicite.
import {
  DEFAULT_BLIND,
  handleBlind,
  publicBlind,
  settleBlind,
  skipBlind,
  startBlind,
  stopBlind,
  tickBlind,
  type BlindState,
} from "./blind";
import {
  DEFAULT_UNDERCOVER,
  handleUndercover,
  leaveUndercover,
  publicUndercover,
  settleUndercover,
  skipUndercover,
  startUndercover,
  tickUndercover,
  type UndercoverState,
} from "./undercover";
import {
  handleBluff,
  leaveBluff,
  publicBluff,
  settleBluff,
  skipBluff,
  startBluff,
  stopBluff,
  tickBluff,
  type BluffState,
} from "./bluff";
import {
  handleWave,
  leaveWave,
  publicWave,
  settleWave,
  skipWave,
  startWave,
  stopWave,
  tickWave,
  type WaveState,
} from "./wave";
import {
  DIRECTIONS,
  DURATIONS,
  GAME_LABELS,
  LIMITS,
  PACKS,
  isThemeChoice,
  type Answer,
  type BlindSettings,
  type Category,
  type ClientMessage,
  type Direction,
  type ErrorCode,
  type Game,
  type Notice,
  type Pack,
  type Phase,
  type PublicPlayer,
  type PublicState,
  type Question,
  type QuestionType,
  type RevealResult,
  type UndercoverSettings,
} from "./protocol";
import { normalizeAvatar, normalizePseudo, normalizeQuestionText, type Profile } from "./validate";

export interface PlayerState {
  deviceId: string;
  /** Identifiant public, seul identifiant diffusé aux autres appareils. */
  id: string;
  pseudo: string;
  avatar: string;
  joinedAt: number;
  connections: number;
  disconnectedAt: number | null;
}

export interface QueuedQuestion {
  id: string;
  type: QuestionType;
  text: string;
  authorDeviceId: string;
}

interface RoundQuestion {
  id: string;
  type: QuestionType;
  text: string;
  fromPlayer: boolean;
  pack: Pack | null;
  warmup: boolean;
  arcRound: number;
}

export interface RoundState {
  number: number;
  question: RoundQuestion;
  /** Joueurs participant à la manche, figés à son ouverture. */
  participants: { deviceId: string; id: string; pseudo: string; avatar: string }[];
  /** Réponses individuelles : ne quittent jamais le serveur. */
  answers: Record<string, Answer>;
  deadline: number;
}

export interface RevealState {
  number: number;
  question: RoundQuestion;
  result: RevealResult;
  deadline: number | null;
}

export interface RoomState {
  code: string;
  createdAt: number;
  players: PlayerState[];
  hostDeviceId: string | null;
  kicked: string[];
  game: Game;
  blindSettings: BlindSettings;
  undercoverSettings: UndercoverSettings;
  blind: BlindState | null;
  undercover: UndercoverState | null;
  wave: WaveState | null;
  bluff: BluffState | null;
  /** Points Undercover par appareil, cumulés d'une partie à l'autre dans la salle. */
  undercoverScores: Record<string, number>;
  usedSongIds: string[];
  usedPairs: number[];
  usedCards: number[];
  usedBluffs: number[];
  categories: Record<Category, boolean>;
  packs: Record<Pack, boolean>;
  direction: Direction;
  directionChosen: boolean;
  directionOffer: Direction[];
  /** Votes d'orientation par deviceId (jamais diffusés individuellement). */
  directionVotes: Record<string, Direction>;
  phase: Phase;
  paused: boolean;
  pausedBy: string | null;
  /** Appareils ayant demandé « 2 secondes, faut qu'on en parle » sur la révélation courante. */
  holdVotes: string[];
  roundNumber: number;
  round: RoundState | null;
  reveal: RevealState | null;
  endDeadline: number | null;
  usedQuestionIds: string[];
  queue: QueuedQuestion[];
  lastWasPlayerQuestion: boolean;
  notice: { kind: Notice; at: number } | null;
  emptySince: number | null;
  destroyed: boolean;
}

export type GameEvent =
  | { type: "connect"; now: number; profile: Profile }
  | { type: "disconnect"; now: number; deviceId: string }
  | { type: "message"; now: number; deviceId: string; message: ClientMessage }
  | { type: "tick"; now: number };

export interface Deps {
  deck: readonly Question[];
  random: () => number;
  newId: () => string;
}

export interface ReduceResult {
  state: RoomState;
  errors: { deviceId: string; code: ErrorCode }[];
  /** Appareils exclus, à déconnecter. */
  kicked: string[];
  /** Connexion refusée (salle pleine, appareil exclu, profil invalide). */
  rejected: ErrorCode | null;
}

function defaultPacks(): Record<Pack, boolean> {
  return Object.fromEntries(PACKS.map((p) => [p, true])) as Record<Pack, boolean>;
}

export function createRoom(code: string, now: number, game: Game = "questions"): RoomState {
  return {
    code,
    createdAt: now,
    players: [],
    hostDeviceId: null,
    kicked: [],
    game,
    blindSettings: { ...DEFAULT_BLIND },
    undercoverSettings: { ...DEFAULT_UNDERCOVER },
    blind: null,
    undercover: null,
    wave: null,
    bluff: null,
    undercoverScores: {},
    usedSongIds: [],
    usedPairs: [],
    usedCards: [],
    usedBluffs: [],
    categories: { soft: true, fun: true, perso: true, coquin: false },
    packs: defaultPacks(),
    direction: "crescendo",
    directionChosen: false,
    directionOffer: [],
    directionVotes: {},
    phase: "lobby",
    paused: false,
    pausedBy: null,
    holdVotes: [],
    roundNumber: 0,
    round: null,
    reveal: null,
    endDeadline: null,
    usedQuestionIds: [],
    queue: [],
    lastWasPlayerQuestion: false,
    notice: null,
    emptySince: now,
    destroyed: false,
  };
}

// ---------- Utilitaires ----------

const isConnected = (p: PlayerState) => p.connections > 0;
const findPlayer = (s: RoomState, deviceId: string) => s.players.find((p) => p.deviceId === deviceId);

const minPlayers = (s: RoomState) => GAME_LABELS[s.game].minPlayers;

/** Blind test et Undercover : un téléphone verrouillé garde sa place, son rôle et ses points jusqu'à la fin. */
const keepsSeats = (s: RoomState) => s.game !== "questions" && (s.phase === "play" || s.phase === "end");

function holdThreshold(s: RoomState): number {
  const connectedGuests = s.players.filter((p) => isConnected(p) && p.deviceId !== s.hostDeviceId).length;
  return Math.min(3, Math.max(2, connectedGuests));
}

/** Rend un pseudo unique dans la salle en ajoutant un suffixe « 2 », « 3 »… */
export function uniquePseudo(base: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const head = [...base].slice(0, LIMITS.pseudoMax - suffix.length).join("").trimEnd();
    const candidate = head + suffix;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

function availableBuiltins(s: RoomState, deck: readonly Question[]): Question[] {
  const used = new Set(s.usedQuestionIds);
  const packs = { ...defaultPacks(), ...s.packs };
  return deck.filter((q) => s.categories[q.category] && packs[q.pack ?? "classique"] && !used.has(q.id));
}

function hasQuestionAvailable(s: RoomState, deck: readonly Question[]): boolean {
  return s.queue.length > 0 || availableBuiltins(s, deck).length > 0;
}

function computeDirectionCounts(votes: Record<string, Direction> | undefined): Record<Direction, number> {
  const counts = Object.fromEntries(DIRECTIONS.map((d) => [d, 0])) as Record<Direction, number>;
  if (!votes) return counts;
  for (const dir of Object.values(votes)) {
    if (dir in counts) counts[dir] += 1;
  }
  return counts;
}

function topVotedDirection(s: RoomState): Direction | null {
  const counts = computeDirectionCounts(s.directionVotes);
  let best: Direction | null = null;
  let max = 0;
  for (const d of DIRECTIONS) {
    if (counts[d] > max) {
      max = counts[d];
      best = d;
    }
  }
  return max > 0 ? best : null;
}

/**
 * Tire les thèmes du prochain choix : la montée douce, ceux déjà demandés par des joueurs, puis des packs activés
 * au hasard qui ont assez de questions neuves. « Sans filtre » seulement si le coquin est déjà activé.
 */
function offerDirections(s: RoomState, deps: Deps) {
  const builtins = availableBuiltins(s, deps.deck);
  const left = (d: Direction) => builtins.filter((q) => q.pack === d).length;
  const counts = computeDirectionCounts(s.directionVotes);
  const wanted = DIRECTIONS.filter((d) => counts[d] > 0).sort((a, b) => counts[b] - counts[a]);
  const bag = DIRECTIONS.filter(
    (d) => d !== "crescendo" && (d !== "piment" || s.categories.coquin) && left(d) >= LIMITS.arcRounds,
  );
  const offer = new Set<Direction>(["crescendo", ...wanted]);
  while (offer.size < LIMITS.themeOffer && bag.length > 0) {
    offer.add(bag.splice(Math.floor(deps.random() * bag.length), 1)[0]!);
  }
  const kept = [...offer].slice(0, LIMITS.themeOffer);
  s.directionOffer = DIRECTIONS.filter((d) => kept.includes(d));
}

function arcPosition(roundNumber: number): number {
  if (roundNumber <= LIMITS.warmupRounds) return 0;
  return ((roundNumber - LIMITS.warmupRounds - 1) % LIMITS.arcRounds) + 1;
}

/**
 * Filtre les questions selon la phase (échauffement 3 manches, puis blocs de 10 manches
 * orientés par le cap choisi), avec repli progressif pour ne jamais bloquer la partie.
 */
function selectPoolForPhase(s: RoomState, builtins: Question[], nextNumber: number): Question[] {
  if (nextNumber <= LIMITS.warmupRounds) {
    const warmup = builtins.filter((q) => q.category === "soft" || q.category === "fun");
    return warmup.length > 0 ? warmup : builtins;
  }
  const direction = s.direction ?? "crescendo";
  let preferred: Question[] = [];
  if (direction === "crescendo") {
    const pos = arcPosition(nextNumber);
    if (pos <= 4) preferred = builtins.filter((q) => q.category === "fun" || q.category === "soft");
    else if (pos <= 8) preferred = builtins.filter((q) => q.category === "perso" || q.category === "fun");
    else preferred = builtins.filter((q) => q.category === "coquin" || q.category === "perso");
  } else {
    // Chaque pack orienté cible ses questions dédiées en priorité.
    preferred = builtins.filter((q) => q.pack === direction);
    if (preferred.length === 0 && direction === "piment") {
      preferred = builtins.filter((q) => q.category === "coquin" || q.category === "perso");
    }
  }
  return preferred.length > 0 ? preferred : builtins;
}

/** Tire la prochaine question : au plus une question du paquet entre deux questions de joueurs. */
function drawQuestion(s: RoomState, deps: Deps): RoundQuestion | null {
  const nextNumber = s.roundNumber + 1;
  const isArcStart =
    nextNumber > LIMITS.warmupRounds && (nextNumber - LIMITS.warmupRounds - 1) % LIMITS.arcRounds === 0;
  const builtins = availableBuiltins(s, deps.deck);
  if (isArcStart) {
    if (!s.directionChosen) {
      const voted = topVotedDirection(s);
      if (voted) {
        s.direction = voted;
      } else if (nextNumber > LIMITS.warmupRounds + LIMITS.arcRounds) {
        // Nouveau bloc de 10 questions sans vote ni choix explicite : on change d'orientation automatiquement.
        const others = DIRECTIONS.filter((d) => {
          if (d === s.direction || d === "crescendo") return false;
          if (d === "piment" && !s.categories.coquin) return false;
          return builtins.some((q) => q.pack === d);
        });
        if (others.length > 0) {
          s.direction = others[Math.floor(deps.random() * others.length)]!;
        }
      }
    }
    s.directionVotes = {};
  }
  s.directionChosen = false;

  const warmup = nextNumber <= LIMITS.warmupRounds;
  const arcRound = arcPosition(nextNumber);
  const takePlayer = s.queue.length > 0 && (!s.lastWasPlayerQuestion || builtins.length === 0);
  if (takePlayer) {
    const q = s.queue.shift()!;
    s.lastWasPlayerQuestion = true;
    return { id: q.id, type: q.type, text: q.text, fromPlayer: true, pack: null, warmup, arcRound };
  }
  if (builtins.length === 0) return null;
  const pool = selectPoolForPhase(s, builtins, nextNumber);
  const q = pool[Math.floor(deps.random() * pool.length)]!;
  s.usedQuestionIds.push(q.id);
  s.lastWasPlayerQuestion = false;
  return {
    id: q.id,
    type: q.type,
    text: q.text,
    fromPlayer: false,
    pack: q.pack ?? "classique",
    warmup,
    arcRound,
  };
}

function setNotice(s: RoomState, kind: Notice, now: number) {
  s.notice = { kind, at: now };
}

function openNextRound(s: RoomState, now: number, deps: Deps) {
  s.reveal = null;
  s.pausedBy = null;
  s.holdVotes = [];
  const question = drawQuestion(s, deps);
  if (!question) {
    endGame(s, now);
    setNotice(s, "no_more_questions", now);
    return;
  }
  s.roundNumber += 1;
  s.phase = "question";
  s.round = {
    number: s.roundNumber,
    question,
    participants: s.players.map((p) => ({ deviceId: p.deviceId, id: p.id, pseudo: p.pseudo, avatar: p.avatar })),
    answers: {},
    deadline: now + DURATIONS.answerMs,
  };
}

function computeResult(round: RoundState): RevealResult {
  const answers = Object.values(round.answers);
  const total = answers.length;
  const noAnswer = round.participants.length - total;
  if (total < LIMITS.minPlayers) return { kind: "insufficient", total };
  if (round.question.type === "yesno") {
    const yes = answers.filter((a) => a.kind === "yesno" && a.yes).length;
    return { kind: "yesno", yes, total, noAnswer };
  }
  const votes = new Map<string, number>();
  for (const a of answers) if (a.kind === "vote") votes.set(a.playerId, (votes.get(a.playerId) ?? 0) + 1);
  const ranking = round.participants
    .filter((p) => votes.has(p.id))
    .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, votes: votes.get(p.id)! }))
    .sort((a, b) => b.votes - a.votes || a.pseudo.localeCompare(b.pseudo, "fr"));
  const max = ranking[0]?.votes ?? 0;
  const winnerIds = ranking.filter((r) => r.votes === max).map((r) => r.playerId);
  return { kind: "vote", ranking, winnerIds, total, noAnswer };
}

function revealRound(s: RoomState, now: number, deps: Deps) {
  const round = s.round;
  if (!round) return;
  if (isThemeChoice(round.number)) offerDirections(s, deps);
  s.holdVotes = [];
  s.reveal = {
    number: round.number,
    question: round.question,
    result: computeResult(round),
    deadline: s.paused ? null : now + (isThemeChoice(round.number) ? DURATIONS.themeChoiceMs : DURATIONS.revealMs),
  };
  // Les réponses individuelles sont effacées dès la révélation.
  s.round = null;
  s.phase = "reveal";
}

function endGame(s: RoomState, now: number) {
  s.phase = "end";
  s.round = null;
  s.reveal = null;
  s.paused = false;
  s.pausedBy = null;
  s.holdVotes = [];
  s.endDeadline = now + DURATIONS.endMs;
}

function backToLobby(s: RoomState) {
  s.phase = "lobby";
  s.round = null;
  s.reveal = null;
  s.paused = false;
  s.pausedBy = null;
  s.holdVotes = [];
  s.endDeadline = null;
  s.blind = null;
  s.undercover = null;
  s.wave = null;
  s.bluff = null;
  s.roundNumber = 0;
  s.directionChosen = false;
  s.directionVotes = {};
}

/** Révèle dès que tous les participants connectés ont répondu. */
function maybeRevealEarly(s: RoomState, now: number, deps: Deps) {
  const round = s.round;
  if (s.phase !== "question" || !round) return;
  const waiting = round.participants.filter((p) => {
    const player = findPlayer(s, p.deviceId);
    return player && isConnected(player) && !round.answers[p.deviceId];
  });
  const connectedParticipants = round.participants.filter((p) => {
    const player = findPlayer(s, p.deviceId);
    return player && isConnected(player);
  });
  if (waiting.length === 0 && connectedParticipants.length > 0) revealRound(s, now, deps);
}

function passHost(s: RoomState, now: number) {
  const candidates = s.players.filter((p) => p.deviceId !== s.hostDeviceId);
  const next = [...candidates].sort((a, b) => Number(isConnected(b)) - Number(isConnected(a)) || a.joinedAt - b.joinedAt)[0];
  s.hostDeviceId = next?.deviceId ?? null;
  if (next) setNotice(s, "host_changed", now);
}

/** Place gardée dont l'appareil est l'hôte absent, alors que quelqu'un d'autre peut reprendre la main. */
const hostNeedsRelay = (s: RoomState, p: PlayerState) =>
  p.deviceId === s.hostDeviceId && !isConnected(p) && s.players.some(isConnected);

function removePlayer(s: RoomState, deviceId: string, now: number, deps: Deps) {
  s.players = s.players.filter((p) => p.deviceId !== deviceId);
  if (s.directionVotes) delete s.directionVotes[deviceId];
  if (s.holdVotes) s.holdVotes = s.holdVotes.filter((d) => d !== deviceId);
  if (s.round) {
    s.round.participants = s.round.participants.filter((p) => p.deviceId !== deviceId);
    delete s.round.answers[deviceId];
  }
  if (s.hostDeviceId === deviceId) passHost(s, now);
  leaveUndercover(s, deviceId, now);
  leaveWave(s, deviceId, now, deps);
  leaveBluff(s, deviceId, now, deps);
  if (s.phase !== "lobby" && s.phase !== "end" && s.players.length < minPlayers(s)) {
    backToLobby(s);
    setNotice(s, "round_cancelled", now);
    return;
  }
  maybeRevealEarly(s, now, deps);
  settleBlind(s, now);
}

function updateEmptySince(s: RoomState, now: number) {
  const anyConnected = s.players.some(isConnected);
  if (anyConnected) s.emptySince = null;
  else if (s.emptySince === null) s.emptySince = now;
}

// ---------- Réducteur ----------

export function reduce(state: RoomState, event: GameEvent, deps: Deps): ReduceResult {
  const s: RoomState = JSON.parse(JSON.stringify(state)) as RoomState;
  const result: ReduceResult = { state: s, errors: [], kicked: [], rejected: null };
  const now = event.now;
  if (s.destroyed) return result;

  switch (event.type) {
    case "connect": {
      const { profile } = event;
      if (s.kicked.includes(profile.deviceId)) {
        result.rejected = "kicked";
        break;
      }
      const existing = findPlayer(s, profile.deviceId);
      if (existing) {
        existing.connections += 1;
        existing.disconnectedAt = null;
        const others = s.players.filter((p) => p !== existing).map((p) => p.pseudo);
        existing.pseudo = uniquePseudo(profile.pseudo, others);
        existing.avatar = profile.avatar;
      } else {
        if (s.players.length >= LIMITS.maxPlayers) {
          result.rejected = "full";
          break;
        }
        s.players.push({
          deviceId: profile.deviceId,
          id: deps.newId(),
          pseudo: uniquePseudo(
            profile.pseudo,
            s.players.map((p) => p.pseudo),
          ),
          avatar: profile.avatar,
          joinedAt: now,
          connections: 1,
          disconnectedAt: null,
        });
        if (s.hostDeviceId === null) s.hostDeviceId = profile.deviceId;
      }
      break;
    }

    case "disconnect": {
      const player = findPlayer(s, event.deviceId);
      if (!player) break;
      player.connections = Math.max(0, player.connections - 1);
      if (player.connections === 0) {
        player.disconnectedAt = now;
        maybeRevealEarly(s, now, deps);
        settleBlind(s, now);
        settleUndercover(s, now);
        settleWave(s, now);
        settleBluff(s, now, deps);
      }
      break;
    }

    case "tick": {
      for (const p of [...s.players]) {
        if (p.disconnectedAt === null || now - p.disconnectedAt < DURATIONS.disconnectGraceMs) continue;
        if (keepsSeats(s)) {
          if (hostNeedsRelay(s, p)) passHost(s, now);
        } else {
          removePlayer(s, p.deviceId, now, deps);
        }
      }
      if (s.phase === "question" && s.round && now >= s.round.deadline) revealRound(s, now, deps);
      else if (s.phase === "reveal" && s.reveal?.deadline != null && now >= s.reveal.deadline) {
        openNextRound(s, now, deps);
      } else if (s.phase === "end" && s.endDeadline !== null && now >= s.endDeadline) backToLobby(s);
      tickBlind(s, now, deps);
      tickUndercover(s, now);
      tickWave(s, now, deps);
      tickBluff(s, now, deps);
      if (s.emptySince !== null && now - s.emptySince >= DURATIONS.emptyRoomMs) {
        s.destroyed = true;
        s.players = [];
        s.queue = [];
        s.round = null;
        s.reveal = null;
        s.blind = null;
        s.undercover = null;
        s.wave = null;
        s.bluff = null;
      }
      break;
    }

    case "message": {
      const player = findPlayer(s, event.deviceId);
      if (!player) break;
      const error = handleMessage(s, player, event.message, now, deps, result);
      if (error) result.errors.push({ deviceId: event.deviceId, code: error });
      break;
    }
  }

  updateEmptySince(s, now);
  return result;
}

function handleMessage(
  s: RoomState,
  player: PlayerState,
  m: ClientMessage,
  now: number,
  deps: Deps,
  result: ReduceResult,
): ErrorCode | null {
  const isHost = s.hostDeviceId === player.deviceId;
  const hostOnly = new Set([
    "setCategory",
    "setPack",
    "setDirection",
    "setGame",
    "setBlind",
    "setUndercover",
    "blindReady",
    "blindMissing",
    "judge",
    "start",
    "removeQuestion",
    "forceReveal",
    "skip",
    "pause",
    "resume",
    "kick",
    "stop",
  ]);
  if (hostOnly.has(m.type) && !isHost) return "forbidden";

  switch (m.type) {
    case "updateProfile": {
      const pseudo = normalizePseudo(m.pseudo);
      const avatar = normalizeAvatar(m.avatar);
      if (!pseudo || !avatar) return "invalid_profile";
      player.pseudo = uniquePseudo(
        pseudo,
        s.players.filter((p) => p !== player).map((p) => p.pseudo),
      );
      player.avatar = avatar;
      return null;
    }

    case "setCategory":
      s.categories[m.category] = m.enabled;
      return null;

    case "setPack":
      s.packs = { ...defaultPacks(), ...s.packs, [m.pack]: m.enabled };
      return null;

    case "setDirection":
      s.direction = m.direction;
      s.directionChosen = true;
      s.packs = { ...defaultPacks(), ...s.packs };
      if (m.direction !== "crescendo") {
        s.packs[m.direction] = true;
      }
      if (m.direction === "piment") {
        s.categories.coquin = true;
        s.categories.perso = true;
      } else if (m.direction === "nocturne") {
        s.categories.perso = true;
      }
      return null;

    case "voteDirection":
      if (!s.directionVotes) s.directionVotes = {};
      s.directionVotes[player.deviceId] = m.direction;
      return null;

    case "setGame":
      if (s.phase !== "lobby") return "wrong_phase";
      s.game = m.game;
      return null;

    case "setBlind":
      if (s.phase !== "lobby") return "wrong_phase";
      s.blindSettings = m.settings;
      return null;

    case "setUndercover":
      if (s.phase !== "lobby") return "wrong_phase";
      s.undercoverSettings = m.settings;
      return null;

    case "blindReady":
    case "blindMissing":
    case "blindAnswer":
    case "buzz":
    case "judge":
      return handleBlind(s, player, m, now, deps);

    case "lie":
    case "pick":
      return handleBluff(s, player, m, now, deps);

    case "newCard":
    case "place":
      return handleWave(s, player, m, now, deps);

    case "clue":
      return s.game === "wave" ? handleWave(s, player, m, now, deps) : handleUndercover(s, player, m, now);

    case "accuse":
    case "guess":
      return handleUndercover(s, player, m, now);

    case "start": {
      // Blind test et Undercover se relancent directement depuis l'écran des résultats.
      if (s.phase !== "lobby" && !(s.phase === "end" && s.game !== "questions")) return "wrong_phase";
      if (s.players.filter(isConnected).length < minPlayers(s)) return "not_enough_players";
      if (s.game !== "questions") {
        backToLobby(s);
        s.notice = null;
        if (s.game === "blind") startBlind(s, now, deps);
        else if (s.game === "wave") startWave(s, deps);
        else if (s.game === "bluff") startBluff(s, now, deps);
        else startUndercover(s, deps);
        return null;
      }
      if (!hasQuestionAvailable(s, deps.deck)) return "no_questions";
      s.paused = false;
      s.notice = null;
      s.roundNumber = 0;
      s.directionChosen = false;
      s.directionVotes = {};
      offerDirections(s, deps);
      openNextRound(s, now, deps);
      return null;
    }

    case "answer": {
      const round = s.round;
      if (s.phase !== "question" || !round) return "wrong_phase";
      if (!round.participants.some((p) => p.deviceId === player.deviceId)) return "wrong_phase";
      if (m.answer.kind !== round.question.type) return "invalid_message";
      if (m.answer.kind === "vote") {
        const targetId = m.answer.playerId;
        if (!round.participants.some((p) => p.id === targetId)) return "invalid_message";
      }
      round.answers[player.deviceId] = m.answer;
      maybeRevealEarly(s, now, deps);
      return null;
    }

    case "submitQuestion": {
      const text = normalizeQuestionText(m.text);
      if (!text) return "invalid_question";
      const pending = s.queue.filter((q) => q.authorDeviceId === player.deviceId).length;
      if (pending >= LIMITS.pendingPerPlayer) return "too_many_questions";
      s.queue.push({ id: deps.newId(), type: m.questionType, text, authorDeviceId: player.deviceId });
      return null;
    }

    case "removeQuestion":
      s.queue = s.queue.filter((q) => q.id !== m.questionId);
      return null;

    case "forceReveal":
      if (s.phase !== "question") return "wrong_phase";
      revealRound(s, now, deps);
      return null;

    case "skip":
      if (s.phase === "play") {
        if (s.game === "blind") skipBlind(s, now, deps);
        else if (s.game === "wave") skipWave(s, now, deps);
        else if (s.game === "bluff") skipBluff(s, now, deps);
        else skipUndercover(s, now);
        return null;
      }
      if (s.phase !== "question" && s.phase !== "reveal") return "wrong_phase";
      s.paused = false;
      s.pausedBy = null;
      openNextRound(s, now, deps);
      return null;

    case "pause": {
      const current = s.blind ?? s.wave ?? s.bluff;
      if (s.phase === "play" && current?.step === "reveal") {
        s.paused = true;
        current.deadline = null;
        return null;
      }
      if (s.phase !== "question" && s.phase !== "reveal") return "wrong_phase";
      s.paused = true;
      s.pausedBy = null;
      if (s.reveal) s.reveal.deadline = null;
      return null;
    }

    case "hold": {
      if (s.phase !== "reveal" || !s.reveal) return "wrong_phase";
      if (s.paused) return null;
      if (isHost) {
        s.paused = true;
        s.pausedBy = player.pseudo;
        s.reveal.deadline = null;
        return null;
      }
      const list = new Set(s.holdVotes ?? []);
      if (list.has(player.deviceId)) list.delete(player.deviceId);
      else list.add(player.deviceId);
      s.holdVotes = [...list];
      if (s.holdVotes.length >= holdThreshold(s)) {
        s.paused = true;
        s.pausedBy = "Le groupe";
        s.reveal.deadline = null;
      }
      return null;
    }

    case "resume":
      if (!s.paused) return null;
      s.paused = false;
      s.pausedBy = null;
      s.holdVotes = [];
      if (s.phase === "reveal") openNextRound(s, now, deps);
      else if (s.phase === "play" && s.blind) skipBlind(s, now, deps);
      else if (s.phase === "play" && s.wave) skipWave(s, now, deps);
      else if (s.phase === "play" && s.bluff) skipBluff(s, now, deps);
      return null;

    case "kick": {
      const target = s.players.find((p) => p.id === m.playerId);
      if (!target || target === player) return "invalid_message";
      s.kicked.push(target.deviceId);
      result.kicked.push(target.deviceId);
      removePlayer(s, target.deviceId, now, deps);
      return null;
    }

    case "stop":
      if (s.phase === "lobby") return "wrong_phase";
      if (s.phase === "end" && s.game !== "questions") {
        backToLobby(s);
        return null;
      }
      if (s.blind && stopBlind(s)) return null;
      if (s.wave && stopWave(s)) return null;
      if (s.bluff && stopBluff(s)) return null;
      s.wave = null;
      s.bluff = null;
      s.blind = null;
      s.undercover = null;
      endGame(s, now);
      return null;
  }
}

/** Prochaine échéance à laquelle envoyer un événement `tick`, ou null. */
export function nextDeadline(s: RoomState): number | null {
  if (s.destroyed) return null;
  const candidates: number[] = [];
  for (const p of s.players) {
    if (p.disconnectedAt === null || (keepsSeats(s) && !hostNeedsRelay(s, p))) continue;
    candidates.push(p.disconnectedAt + DURATIONS.disconnectGraceMs);
  }
  const inGame = s.phase === "play" ? (s.blind?.deadline ?? s.undercover?.deadline ?? s.wave?.deadline ?? s.bluff?.deadline ?? null) : null;
  if (inGame !== null) candidates.push(inGame);
  if (s.phase === "question" && s.round) candidates.push(s.round.deadline);
  if (s.phase === "reveal" && s.reveal?.deadline != null) candidates.push(s.reveal.deadline);
  if (s.phase === "end" && s.endDeadline !== null) candidates.push(s.endDeadline);
  if (s.emptySince !== null) candidates.push(s.emptySince + DURATIONS.emptyRoomMs);
  return candidates.length ? Math.min(...candidates) : null;
}

// ---------- Projection publique ----------

/** Vue de la salle pour un appareil donné. Ne contient jamais la réponse d'un autre joueur. */
export function toPublicState(s: RoomState, deviceId: string, now: number, deck: readonly Question[]): PublicState {
  const me = findPlayer(s, deviceId);
  const isHost = s.hostDeviceId === deviceId;
  const round = s.round;
  const participantSet = new Set(round?.participants.map((p) => p.deviceId) ?? []);
  const connectedCount = s.players.filter(isConnected).length;

  const players: PublicPlayer[] = [...s.players]
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      pseudo: p.pseudo,
      avatar: p.avatar,
      isHost: p.deviceId === s.hostDeviceId,
      connected: isConnected(p),
      answered: !!round?.answers[p.deviceId],
      spectator: s.phase === "question" && !participantSet.has(p.deviceId),
    }));

  return {
    code: s.code,
    phase: s.phase,
    game: s.game,
    blindSettings: { ...s.blindSettings },
    undercoverSettings: { ...s.undercoverSettings },
    blind: publicBlind(s, deviceId),
    undercover: publicUndercover(s, deviceId),
    wave: publicWave(s, deviceId),
    bluff: publicBluff(s, deviceId),
    paused: s.paused,
    pausedBy: s.pausedBy ?? null,
    holdCount: (s.holdVotes ?? []).length,
    holdTarget: holdThreshold(s),
    serverNow: now,
    players,
    categories: { ...s.categories },
    packs: { ...defaultPacks(), ...s.packs },
    direction: s.direction ?? "crescendo",
    directionChosen: !!s.directionChosen,
    directionOffer: [...s.directionOffer],
    directionVotes: computeDirectionCounts(s.directionVotes),
    warmupDone: s.roundNumber >= LIMITS.warmupRounds,
    arcRound: arcPosition(s.roundNumber),
    arcTotal: LIMITS.arcRounds,
    canStart:
      (s.phase === "lobby" || (s.phase === "end" && s.game !== "questions")) &&
      connectedCount >= minPlayers(s) &&
      (s.game !== "questions" || hasQuestionAvailable(s, deck)),
    missingPlayers: Math.max(0, minPlayers(s) - connectedCount),
    round: round
      ? {
          number: round.number,
          type: round.question.type,
          text: round.question.text,
          fromPlayer: round.question.fromPlayer,
          pack: round.question.pack,
          warmup: round.question.warmup,
          arcRound: round.question.arcRound,
          arcTotal: LIMITS.arcRounds,
          participantIds: round.participants.map((p) => p.id),
          answeredCount: Object.keys(round.answers).length,
          participantCount: round.participants.length,
          deadline: round.deadline,
        }
      : null,
    reveal: s.reveal
      ? {
          number: s.reveal.number,
          type: s.reveal.question.type,
          text: s.reveal.question.text,
          fromPlayer: s.reveal.question.fromPlayer,
          pack: s.reveal.question.pack,
          warmup: s.reveal.question.warmup,
          arcRound: s.reveal.question.arcRound,
          arcTotal: LIMITS.arcRounds,
          result: s.reveal.result,
          deadline: s.reveal.deadline,
        }
      : null,
    endDeadline: s.endDeadline,
    queueCount: s.queue.length,
    notice: s.notice,
    you: {
      id: me?.id ?? "",
      isHost,
      spectator: s.phase === "question" && !participantSet.has(deviceId),
      answer: round?.answers[deviceId] ?? null,
      pendingQuestions: s.queue.filter((q) => q.authorDeviceId === deviceId).length,
      directionVote: s.directionVotes?.[deviceId] ?? null,
      holdVoted: (s.holdVotes ?? []).includes(deviceId),
    },
    hostQueue: isHost ? s.queue.map((q) => ({ id: q.id, type: q.type, text: q.text })) : null,
  };
}
