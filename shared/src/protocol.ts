// Protocole partagé entre l'app et le serveur (design D6/D7).

export const CATEGORIES = ["soft", "fun", "perso", "coquin"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  soft: "Soft",
  fun: "Fun",
  perso: "Perso",
  coquin: "Coquin",
};

export const PACKS = [
  "classique",
  "profiler",
  "survie",
  "dilemmes",
  "ego",
  "travail",
  "voyage",
  "pop",
  "secrets",
  "couple",
  "nocturne",
  "piment",
  "geek",
  "gore",
  "divas",
  "complot",
  "bouffe",
  "animaux",
  "beauf",
  "moyenage",
] as const;
export type Pack = (typeof PACKS)[number];

export const PACK_LABELS: Record<Pack, { title: string; subtitle: string }> = {
  classique: { title: "Classique", subtitle: "Habitudes & brise-glace" },
  profiler: { title: "Profiler", subtitle: "Profils, alibis & coups tordus" },
  survie: { title: "Survie & Extrême", subtitle: "Île déserte & apocalypse" },
  dilemmes: { title: "Cas de conscience", subtitle: "Dilemmes & vérités" },
  ego: { title: "Ego & Mauvaise foi", subtitle: "Fierté & petits défauts" },
  travail: { title: "Bureau & Galères", subtitle: "Collègues, visios & flemme" },
  voyage: { title: "Road-trip", subtitle: "Aéroports, camping & valises" },
  pop: { title: "Ciné & Légendes", subtitle: "Horreur, gloire & karaoké" },
  secrets: { title: "Jardin secret", subtitle: "Double vie & aveux" },
  couple: { title: "Amours & Ex", subtitle: "Crushs, râteaux & histoires" },
  nocturne: { title: "Fin de soirée", subtitle: "Confidences de 3 h du matin" },
  piment: { title: "Sans filtre", subtitle: "Audace & terrain très chaud" },
  geek: { title: "Geek & Tryhard", subtitle: "LAN, bugs, IA & lore obscur" },
  gore: { title: "Gore & Macabre", subtitle: "Humour noir, sang & frissons" },
  divas: { title: "Céline & Variété", subtitle: "Céline Dion, pleurs & refrains" },
  complot: { title: "Complots & Ovnis", subtitle: "Terre plate, chats & parano" },
  bouffe: { title: "Gros Porc", subtitle: "Raclette, kébab & crimes culinaires" },
  animaux: { title: "Bêtes & Oies", subtitle: "Chats tyrans & bagarre d'oies" },
  beauf: { title: "Tuning & Kitsch", subtitle: "Claquettes, Ricard & néons" },
  moyenage: { title: "Médiéval & Bûcher", subtitle: "Gueux, peste & dragons éco+" },
};

export const DIRECTIONS = [
  "crescendo",
  "profiler",
  "survie",
  "dilemmes",
  "ego",
  "travail",
  "voyage",
  "pop",
  "secrets",
  "couple",
  "nocturne",
  "piment",
  "geek",
  "gore",
  "divas",
  "complot",
  "bouffe",
  "animaux",
  "beauf",
  "moyenage",
] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const DIRECTION_LABELS: Record<Direction, { title: string; subtitle: string }> = {
  crescendo: { title: "Montée douce", subtitle: "Monte progressivement d'intensité" },
  profiler: { title: "Profiler", subtitle: "Profils, alibis & filatures" },
  survie: { title: "Survie & Extrême", subtitle: "Apocalypse & sang-froid" },
  dilemmes: { title: "Cas de conscience", subtitle: "Tentations & loyauté" },
  ego: { title: "Ego & Mauvaise foi", subtitle: "Fierté & piques assumées" },
  travail: { title: "Bureau & Galères", subtitle: "Réunions, chefs & flemme" },
  voyage: { title: "Road-trip", subtitle: "Imprévus de vacances" },
  pop: { title: "Ciné & Légendes", subtitle: "Pop culture & grand écran" },
  secrets: { title: "Jardin secret", subtitle: "Mensonges & double vie" },
  couple: { title: "Amours & Ex", subtitle: "Crushs, ex & séduction" },
  nocturne: { title: "Fin de soirée", subtitle: "Confidences de 3 h du mat" },
  piment: { title: "Sans filtre", subtitle: "Active le coquin sans détour" },
  geek: { title: "Geek & Tryhard", subtitle: "Code, jeux & références" },
  gore: { title: "Gore & Macabre", subtitle: "Humour très noir & frissons" },
  divas: { title: "Céline & Variété", subtitle: "Pour chanter Titanic à tue-tête" },
  complot: { title: "Complots & Ovnis", subtitle: "Théories barrées & paranormal" },
  bouffe: { title: "Gros Porc", subtitle: "Bouffe honteuse & fringales" },
  animaux: { title: "Bêtes & Oies", subtitle: "Animaux bizarres & nature" },
  beauf: { title: "Tuning & Kitsch", subtitle: "Autodérision 100 % terroir" },
  moyenage: { title: "Médiéval & Bûcher", subtitle: "Époque barbare & sorcellerie" },
};

export type QuestionType = "vote" | "yesno";

export interface Question {
  id: string;
  category: Category;
  type: QuestionType;
  text: string;
  pack?: Pack;
}

export type Phase = "lobby" | "question" | "reveal" | "end";

export const LIMITS = {
  pseudoMax: 20,
  avatarMax: 16,
  deviceIdMax: 64,
  questionMin: 5,
  questionMax: 140,
  pendingPerPlayer: 3,
  maxPlayers: 30,
  minPlayers: 3,
  warmupRounds: 3,
  arcRounds: 10,
} as const;

export const DURATIONS = {
  answerMs: 30_000,
  revealMs: 8_000,
  endMs: 5_000,
  disconnectGraceMs: 30_000,
  emptyRoomMs: 10 * 60_000,
} as const;

// Code de salle : 4 lettres majuscules, sans I ni O.
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z]{4}$/;

export type Answer = { kind: "vote"; playerId: string } | { kind: "yesno"; yes: boolean };

// ---------- Client -> serveur ----------
// L'identité (deviceId, pseudo, avatar) est transmise dans la query string de la connexion.

export type ClientMessage =
  | { type: "updateProfile"; pseudo: string; avatar: string }
  | { type: "setCategory"; category: Category; enabled: boolean }
  | { type: "setPack"; pack: Pack; enabled: boolean }
  | { type: "setDirection"; direction: Direction }
  | { type: "voteDirection"; direction: Direction }
  | { type: "start" }
  | { type: "answer"; answer: Answer }
  | { type: "submitQuestion"; questionType: QuestionType; text: string }
  | { type: "removeQuestion"; questionId: string }
  | { type: "forceReveal" }
  | { type: "skip" }
  | { type: "pause" }
  | { type: "hold" }
  | { type: "resume" }
  | { type: "kick"; playerId: string }
  | { type: "stop" };

// ---------- Serveur -> client ----------

export interface PublicPlayer {
  id: string;
  pseudo: string;
  avatar: string;
  isHost: boolean;
  connected: boolean;
  /** A répondu à la manche en cours (jamais le contenu de la réponse). */
  answered: boolean;
  /** Arrivé pendant la manche : ne participe qu'à la suivante. */
  spectator: boolean;
}

export interface PublicRound {
  number: number;
  type: QuestionType;
  text: string;
  fromPlayer: boolean;
  pack?: Pack | null;
  warmup?: boolean;
  arcRound?: number;
  arcTotal?: number;
  participantIds: string[];
  answeredCount: number;
  participantCount: number;
  deadline: number;
}

export type RevealResult =
  | {
      kind: "vote";
      /** Classement des joueurs désignés, du plus de voix au moins. */
      ranking: { playerId: string; pseudo: string; avatar: string; votes: number }[];
      winnerIds: string[];
      total: number;
      noAnswer: number;
    }
  | { kind: "yesno"; yes: number; total: number; noAnswer: number }
  | { kind: "insufficient"; total: number };

export interface PublicReveal {
  number: number;
  type: QuestionType;
  text: string;
  fromPlayer: boolean;
  pack?: Pack | null;
  warmup?: boolean;
  arcRound?: number;
  arcTotal?: number;
  result: RevealResult;
  /** null quand la partie est en pause. */
  deadline: number | null;
}

export type Notice = "host_changed" | "round_cancelled" | "no_more_questions";

export interface PublicState {
  code: string;
  phase: Phase;
  paused: boolean;
  pausedBy?: string | null;
  holdCount?: number;
  holdTarget?: number;
  serverNow: number;
  players: PublicPlayer[];
  categories: Record<Category, boolean>;
  packs?: Record<Pack, boolean>;
  direction?: Direction;
  directionChosen?: boolean;
  directionVotes?: Record<Direction, number>;
  warmupDone?: boolean;
  arcRound?: number;
  arcTotal?: number;
  canStart: boolean;
  missingPlayers: number;
  round: PublicRound | null;
  reveal: PublicReveal | null;
  endDeadline: number | null;
  queueCount: number;
  notice: { kind: Notice; at: number } | null;
  you: {
    id: string;
    isHost: boolean;
    spectator: boolean;
    answer: Answer | null;
    pendingQuestions: number;
    directionVote?: Direction | null;
    holdVoted?: boolean;
  };
  /** Questions de joueurs en attente, visibles par l'hôte seulement (sans auteur). */
  hostQueue: { id: string; type: QuestionType; text: string }[] | null;
}

export type ErrorCode =
  | "not_found"
  | "full"
  | "kicked"
  | "invalid_profile"
  | "invalid_message"
  | "forbidden"
  | "not_enough_players"
  | "no_questions"
  | "too_many_questions"
  | "invalid_question"
  | "wrong_phase";

export type ServerMessage =
  | { type: "state"; state: PublicState }
  | { type: "error"; code: ErrorCode; message: string }
  | { type: "kicked" }
  | { type: "gone"; reason: "not_found" | "closed" };

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  not_found: "Partie introuvable",
  full: "Partie complète",
  kicked: "Tu as été exclu de cette partie",
  invalid_profile: "Pseudo invalide (1 à 20 caractères)",
  invalid_message: "Message invalide",
  forbidden: "Seul l'hôte peut faire ça",
  not_enough_players: "Il faut au moins 3 joueurs",
  no_questions: "Aucune question disponible",
  too_many_questions: "Tu as déjà 3 questions en attente",
  invalid_question: "La question doit faire entre 5 et 140 caractères",
  wrong_phase: "Pas possible maintenant",
};

export interface RecentGameStat {
  endedAt: number;
  durationMs: number;
  rounds: number;
}

export interface DurationBuckets {
  under2m: number;
  from2to10m: number;
  from10to30m: number;
  over30m: number;
}

/** Statistiques agrégées d'activité des parties (sans données joueurs). */
export interface AdminStats {
  roomsCreated: number;
  gamesStarted: number;
  gamesFinished: number;
  totalDurationMs: number;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  totalRounds: number;
  buckets: DurationBuckets;
  recent: RecentGameStat[];
}

export function emptyAdminStats(): AdminStats {
  return {
    roomsCreated: 0,
    gamesStarted: 0,
    gamesFinished: 0,
    totalDurationMs: 0,
    minDurationMs: null,
    maxDurationMs: null,
    totalRounds: 0,
    buckets: { under2m: 0, from2to10m: 0, from10to30m: 0, over30m: 0 },
    recent: [],
  };
}
