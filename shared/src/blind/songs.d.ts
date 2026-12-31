export interface Song {
  id: string;
  title: string;
  artist: string;
  year: number;
  origin: "fr" | "int";
  kind: "chanson" | "film" | "serie";
  level?: 1 | 2;
  style?: string;
  work?: string;
  key?: string;
  tags?: string[];
}
export const SONGS: Song[];
