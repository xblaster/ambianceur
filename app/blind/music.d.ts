export function findPreview(song: {
  id: string;
  title: string;
  artist: string;
  year: number;
  key?: string;
}): Promise<{ url: string } | null>;
