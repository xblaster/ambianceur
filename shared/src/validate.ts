import { BLIND_THEMES } from "./blind/themes";
import {
  BLIND_LEVELS,
  BLIND_MODES,
  BLIND_ROUNDS,
  CATEGORIES,
  DIRECTIONS,
  GAMES,
  LIMITS,
  PACKS,
  UNDERCOVER_LIMITS,
  type Answer,
  type BlindSettings,
  type Category,
  type ClientMessage,
  type Direction,
  type Game,
  type Pack,
  type QuestionType,
  type UndercoverSettings,
} from "./protocol";

export interface Profile {
  deviceId: string;
  pseudo: string;
  avatar: string;
}

/** Normalise un pseudo (espaces) ; renvoie null s'il est invalide. */
export function normalizePseudo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const pseudo = raw.trim().replace(/\s+/g, " ");
  if (pseudo.length === 0 || [...pseudo].length > LIMITS.pseudoMax) return null;
  return pseudo;
}

export function normalizeAvatar(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const avatar = raw.trim();
  if (avatar.length === 0 || avatar.length > LIMITS.avatarMax) return null;
  return avatar;
}

export function isDeviceId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[A-Za-z0-9-]{8,64}$/.test(raw);
}

export function parseProfile(raw: { deviceId?: unknown; pseudo?: unknown; avatar?: unknown }): Profile | null {
  const pseudo = normalizePseudo(raw.pseudo);
  const avatar = normalizeAvatar(raw.avatar);
  if (!isDeviceId(raw.deviceId) || !pseudo || !avatar) return null;
  return { deviceId: raw.deviceId, pseudo, avatar };
}

/** Normalise le texte d'une question proposée ; null s'il est hors limites. */
export function normalizeQuestionText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/\s+/g, " ");
  const length = [...text].length;
  if (length < LIMITS.questionMin || length > LIMITS.questionMax) return null;
  return text;
}

const isCategory = (v: unknown): v is Category => CATEGORIES.includes(v as Category);
const isPack = (v: unknown): v is Pack => PACKS.includes(v as Pack);
const isDirection = (v: unknown): v is Direction => DIRECTIONS.includes(v as Direction);
const isQuestionType = (v: unknown): v is QuestionType => v === "vote" || v === "yesno";
const isShortString = (v: unknown, max = 64): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

function parseAnswer(raw: unknown): Answer | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as Record<string, unknown>;
  if (a.kind === "vote" && isShortString(a.playerId)) return { kind: "vote", playerId: a.playerId };
  if (a.kind === "yesno" && typeof a.yes === "boolean") return { kind: "yesno", yes: a.yes };
  return null;
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export const isGame = (v: unknown): v is Game => GAMES.includes(v as Game);

/** Extrait diffusé aux autres téléphones : seulement les serveurs audio d'Apple, en https. */
export function isPreviewUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 500) return false;
  return /^https:\/\/(?:[a-z0-9-]+\.)+(?:itunes\.apple|mzstatic)\.com\/[^\s"'<>\\]*$/i.test(raw);
}

function parseBlindSettings(raw: unknown): BlindSettings | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { theme, level, mode, rounds } = raw as BlindSettings;
  if (!BLIND_THEMES.some((t) => t.id === theme)) return null;
  if (!BLIND_LEVELS.includes(level) || !BLIND_MODES.includes(mode)) return null;
  if (!(BLIND_ROUNDS as readonly number[]).includes(rounds)) return null;
  return { theme, level, mode, rounds };
}

function parseUndercoverSettings(raw: unknown): UndercoverSettings | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { undercovers, white } = raw as UndercoverSettings;
  if (!isInt(undercovers, 0, UNDERCOVER_LIMITS.maxUndercovers) || typeof white !== "boolean") return null;
  return { undercovers, white };
}

/**
 * Valide un message brut reçu d'un client. Renvoie null pour tout message mal formé.
 * Les contraintes métier (longueur des questions, droits de l'hôte…) sont vérifiées par la logique de jeu.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 2_000) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case "start":
    case "forceReveal":
    case "skip":
    case "pause":
    case "hold":
    case "resume":
    case "stop":
    case "newCard":
      return { type: m.type };
    case "setGame":
      return isGame(m.game) ? { type: "setGame", game: m.game } : null;
    case "setBlind": {
      const settings = parseBlindSettings(m.settings);
      return settings ? { type: "setBlind", settings } : null;
    }
    case "setUndercover": {
      const settings = parseUndercoverSettings(m.settings);
      return settings ? { type: "setUndercover", settings } : null;
    }
    case "blindReady":
      return isInt(m.token, 0, 1e9) && isPreviewUrl(m.url) ? { type: "blindReady", token: m.token, url: m.url } : null;
    case "blindMissing":
    case "buzz":
      return isInt(m.token, 0, 1e9) ? { type: m.type, token: m.token } : null;
    case "blindAnswer":
      return isInt(m.token, 0, 1e9) && isInt(m.choice, 0, 3)
        ? { type: "blindAnswer", token: m.token, choice: m.choice }
        : null;
    case "place":
      return isInt(m.value, 0, 100) ? { type: "place", value: m.value } : null;
    case "judge":
      return typeof m.correct === "boolean" ? { type: "judge", correct: m.correct } : null;
    case "pick":
      return isInt(m.choice, 0, 20) ? { type: "pick", choice: m.choice } : null;
    case "clue":
    case "lie":
    case "guess":
      return typeof m.text === "string" && m.text.length <= 200 ? { type: m.type, text: m.text } : null;
    case "accuse":
      return isShortString(m.playerId) ? { type: "accuse", playerId: m.playerId } : null;
    case "updateProfile":
      return typeof m.pseudo === "string" && typeof m.avatar === "string"
        ? { type: "updateProfile", pseudo: m.pseudo, avatar: m.avatar }
        : null;
    case "setCategory":
      return isCategory(m.category) && typeof m.enabled === "boolean"
        ? { type: "setCategory", category: m.category, enabled: m.enabled }
        : null;
    case "setPack":
      return isPack(m.pack) && typeof m.enabled === "boolean"
        ? { type: "setPack", pack: m.pack, enabled: m.enabled }
        : null;
    case "setDirection":
      return isDirection(m.direction)
        ? { type: "setDirection", direction: m.direction }
        : null;
    case "voteDirection":
      return isDirection(m.direction)
        ? { type: "voteDirection", direction: m.direction }
        : null;
    case "answer": {
      const answer = parseAnswer(m.answer);
      return answer ? { type: "answer", answer } : null;
    }
    case "submitQuestion":
      return isQuestionType(m.questionType) && typeof m.text === "string" && m.text.length <= 1_000
        ? { type: "submitQuestion", questionType: m.questionType, text: m.text }
        : null;
    case "removeQuestion":
      return isShortString(m.questionId) ? { type: "removeQuestion", questionId: m.questionId } : null;
    case "kick":
      return isShortString(m.playerId) ? { type: "kick", playerId: m.playerId } : null;
    default:
      return null;
  }
}
