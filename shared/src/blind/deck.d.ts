import type { Song } from "./songs.js";
export function buildDeck(songs: Song[], played: string[], byId: Map<string, Song>, random?: () => number): string[];
export function reorderRest(
  deck: string[],
  index: number,
  played: string[],
  byId: Map<string, Song>,
  random?: () => number,
): string[];
