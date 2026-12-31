// Protocole partagé entre l'app et le serveur (design D6/D7).

/** Jeux proposés dans une salle : l'hôte en change, le groupe et le code restent. */
export const GAMES = ["questions", "blind", "undercover", "wave", "bluff"] as const;
export type Game = (typeof GAMES)[number];

export const GAME_LABELS: Record<Game, { title: string; subtitle: string; minPlayers: number }> = {
  questions: { title: "Ambianceur", subtitle: "Questions secrètes sur le groupe", minPlayers: 3 },
  blind: { title: "Blind test", subtitle: "La musique joue, qui trouve ?", minPlayers: 2 },
  undercover: { title: "Undercover", subtitle: "Un mot secret, des intrus parmi vous", minPlayers: 3 },
  wave: { title: "Longueur d'onde", subtitle: "Un indice, une cible, qui te comprend ?", minPlayers: 3 },
  bluff: { title: "Bluff", subtitle: "Mentez bien, trouvez la vraie réponse", minPlayers: 3 },
};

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

/** « play » : blind test ou undercover en cours, le détail est dans leur propre état. */
export type Phase = "lobby" | "question" | "reveal" | "play" | "end";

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
  /** Thèmes proposés à chaque choix, les mêmes sur tous les téléphones. */
  themeOffer: 6,
} as const;

export const DURATIONS = {
  // Rythme posé : on lit, on rit, on commente. L'hôte peut toujours accélérer avec « Suite ».
  answerMs: 45_000,
  revealMs: 15_000,
  /** Révélation suivie du choix du thème : le temps de lire le résultat, puis de choisir. */
  themeChoiceMs: 20_000,
  endMs: 5_000,
  disconnectGraceMs: 30_000,
  emptyRoomMs: 10 * 60_000,
} as const;

// ---------- Blind test ----------

export const BLIND_LEVELS = ["tubes", "melange", "pointu"] as const;
export type BlindLevel = (typeof BLIND_LEVELS)[number];
/** « choix » : 4 propositions, tout le monde joue. « buzzer » : le premier qui buzze répond à voix haute, l'hôte arbitre. */
export const BLIND_MODES = ["choix", "buzzer"] as const;
export type BlindMode = (typeof BLIND_MODES)[number];
export const BLIND_ROUNDS = [5, 10, 20, 30] as const;

export interface BlindSettings {
  theme: string;
  level: BlindLevel;
  mode: BlindMode;
  rounds: number;
}

export const BLIND_TIMES = {
  /** L'appareil de l'hôte cherche l'extrait et lance le son. */
  loadingMs: 40_000,
  playMs: 28_000,
  revealMs: 15_000,
  maxMisses: 5,
} as const;

/** De quoi chercher l'extrait : envoyé à l'hôte seulement, jamais affiché. */
export interface BlindSearch {
  id: string;
  title: string;
  artist: string;
  year: number;
  key?: string;
}

export interface BlindAnswer {
  title: string;
  artist: string;
  year: number;
  /** Film ou série à deviner ; absent pour une chanson. */
  work?: string;
}

export interface PublicBlind {
  step: "loading" | "playing" | "buzzed" | "reveal";
  mode: BlindMode;
  round: number;
  total: number;
  /** Change à chaque morceau, y compris quand un extrait introuvable est remplacé. */
  token: number;
  guess: "chanson" | "oeuvre";
  options: { label: string; sub: string }[];
  audioUrl: string | null;
  deadline: number | null;
  answeredIds: string[];
  buzzerId: string | null;
  lockedIds: string[];
  /** Réponse : pour tous à la révélation, pour l'arbitre (hôte) dès qu'un joueur a buzzé. */
  answer: BlindAnswer | null;
  /** Bonne proposition, connue à la révélation seulement. */
  correct: number | null;
  gains: { playerId: string; points: number }[];
  scores: { playerId: string; pseudo: string; avatar: string; points: number }[];
  yourChoice: number | null;
  search: BlindSearch | null;
}

// ---------- Undercover ----------

export type UndercoverRole = "civil" | "undercover" | "white";
export const ROLE_LABELS: Record<UndercoverRole, string> = {
  civil: "Civil",
  undercover: "Undercover",
  white: "Mister White",
};

export interface UndercoverSettings {
  /** Nombre d'Undercover ; 0 = réglé d'après le nombre de joueurs. */
  undercovers: number;
  white: boolean;
}

export const UNDERCOVER_LIMITS = { clueMax: 40, guessMax: 40, maxUndercovers: 5, outMs: 15_000, guessMs: 90_000 } as const;

export interface PublicSeat {
  id: string;
  pseudo: string;
  avatar: string;
  out: boolean;
  /** Connu de tous une fois le joueur éliminé ou la partie finie. */
  role: UndercoverRole | null;
  clues: string[];
  voted: boolean;
}

export interface PublicUndercover {
  step: "clues" | "vote" | "out" | "guess";
  turn: number;
  seats: PublicSeat[];
  /** Joueur qui doit donner son indice. */
  speakerId: string | null;
  /** Joueurs éligibles au vote (réduit aux ex aequo lors d'un second vote). */
  candidateIds: string[];
  revote: boolean;
  /** Composition de départ, publique. */
  counts: Record<UndercoverRole, number>;
  lastVote: { outId: string | null; tally: { playerId: string; votes: number }[]; guess: string | null } | null;
  deadline: number | null;
  result: {
    winner: "civils" | "infiltres" | "white";
    civilWord: string;
    undercoverWord: string;
  } | null;
  scores: { playerId: string; pseudo: string; avatar: string; points: number }[];
  /** Le rôle n'est jamais annoncé à l'Undercover : il ne voit que son mot. */
  you: { playing: boolean; word: string | null; isWhite: boolean; out: boolean; vote: string | null };
}

/** Révélation qui ouvre un nouveau bloc de questions : fin d'échauffement, puis toutes les 10 manches. */
export const isThemeChoice = (roundNumber: number): boolean =>
  roundNumber >= LIMITS.warmupRounds && (roundNumber - LIMITS.warmupRounds) % LIMITS.arcRounds === 0;

// ---------- Longueur d'onde ----------

export const WAVE = {
  clueMax: 60,
  maxRounds: 10,
  guessMs: 75_000,
  revealMs: 20_000,
  /** Points selon l'écart à la cible, sur une échelle de 0 à 100. */
  bands: [
    { within: 4, points: 4 },
    { within: 10, points: 3 },
    { within: 18, points: 2 },
  ],
} as const;

export interface PublicWave {
  step: "clue" | "guess" | "reveal";
  round: number;
  total: number;
  left: string;
  right: string;
  clue: string;
  guideId: string | null;
  /** Position de la cible : pour le guide seulement, puis pour tous à la révélation. */
  target: number | null;
  deadline: number | null;
  placedIds: string[];
  guesses: { playerId: string; value: number }[];
  gains: { playerId: string; points: number }[];
  scores: { playerId: string; pseudo: string; avatar: string; points: number }[];
  yourValue: number | null;
}

// ---------- Bluff ----------

export const BLUFF = {
  rounds: 6,
  lieMax: 50,
  writeMs: 90_000,
  voteMs: 60_000,
  revealMs: 30_000,
  /** Mensonges montrés avec la vraie réponse. */
  minLies: 3,
  maxLies: 7,
  truthPoints: 2,
  foolPoints: 1,
} as const;

export interface PublicBluff {
  step: "write" | "vote" | "reveal";
  round: number;
  total: number;
  question: string;
  deadline: number | null;
  /** Ont écrit (ou voté), sans dire quoi. */
  doneIds: string[];
  options: string[];
  yourLie: string | null;
  yourOption: number | null;
  yourPick: number | null;
  /** Auteurs et votes : à la révélation seulement. */
  results: { text: string; truth: boolean; authorIds: string[]; voterIds: string[] }[];
  gains: { playerId: string; points: number }[];
  scores: { playerId: string; pseudo: string; avatar: string; points: number }[];
}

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
  | { type: "setGame"; game: Game }
  | { type: "setBlind"; settings: BlindSettings }
  | { type: "setUndercover"; settings: UndercoverSettings }
  | { type: "blindReady"; token: number; url: string }
  | { type: "blindMissing"; token: number }
  | { type: "blindAnswer"; token: number; choice: number }
  | { type: "buzz"; token: number }
  | { type: "judge"; correct: boolean }
  | { type: "clue"; text: string }
  | { type: "accuse"; playerId: string }
  | { type: "guess"; text: string }
  | { type: "newCard" }
  | { type: "lie"; text: string }
  | { type: "pick"; choice: number }
  | { type: "place"; value: number }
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

export type Notice = "host_changed" | "round_cancelled" | "no_more_questions" | "no_sound";

export interface PublicState {
  code: string;
  phase: Phase;
  game?: Game;
  blindSettings?: BlindSettings;
  undercoverSettings?: UndercoverSettings;
  blind?: PublicBlind | null;
  undercover?: PublicUndercover | null;
  wave?: PublicWave | null;
  bluff?: PublicBluff | null;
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
  /** Les quelques thèmes proposés, identiques pour tous. */
  directionOffer?: Direction[];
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
  | "invalid_clue"
  | "too_true"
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
  not_enough_players: "Pas assez de joueurs pour ce jeu",
  no_questions: "Aucune question disponible",
  too_many_questions: "Tu as déjà 3 questions en attente",
  invalid_question: "La question doit faire entre 5 et 140 caractères",
  invalid_clue: "Interdit de donner ton mot !",
  too_true: "Oups, c'est la vraie réponse ! Invente autre chose, et chut.",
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
