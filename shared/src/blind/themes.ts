// Thèmes du blind test, communs au jeu en salle et à la version sur un seul téléphone (/blind/).

/** 1950 = « avant 1960 » : toutes les chansons plus anciennes. */
export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

export interface BlindTheme {
  id: string;
  title: string;
  sub: string;
  decades: number[];
  origin: "all" | "fr" | "int";
  kind: "chanson" | "ecran" | "tout";
  tag?: string;
}

const theme = (
  id: string,
  title: string,
  sub: string,
  rest: Partial<Omit<BlindTheme, "id" | "title" | "sub">> = {},
): BlindTheme => ({ id, title, sub, decades: DECADES, origin: "all", kind: "chanson", ...rest });

export const BLIND_THEMES: BlindTheme[] = /* @__PURE__ */ [
  /* @__PURE__ */ theme("tout", "Tout", "Toutes les chansons, partout"),
  /* @__PURE__ */ theme("fr", "100 % français", "Chanté en français", { origin: "fr" }),
  /* @__PURE__ */ theme("int", "International", "Tout sauf le français", { origin: "int" }),
  /* @__PURE__ */ theme("ecran", "Films & séries", "Devine le film ou la série", { kind: "ecran" }),
  /* @__PURE__ */ theme("disney", "Disney", "Des classiques à Encanto", { kind: "ecran", tag: "disney" }),
  /* @__PURE__ */ theme("score", "Grands compositeurs", "Williams, Zimmer, Powell…", { kind: "ecran", tag: "score" }),
  /* @__PURE__ */ theme("retro", "Avant 1960", "Piaf, Trenet, Elvis…", { decades: [1950] }),
  /* @__PURE__ */ theme("6070", "Années 60-70", "Yéyé, disco & rock", { decades: [1960, 1970] }),
  /* @__PURE__ */ theme("80", "Années 80", "Synthés & Top 50", { decades: [1980] }),
  /* @__PURE__ */ theme("90", "Années 90", "Dance, grunge & rap", { decades: [1990] }),
  /* @__PURE__ */ theme("2000", "Années 2000", "R'n'B, pop & Star Ac'", { decades: [2000] }),
  /* @__PURE__ */ theme("recent", "Depuis 2010", "Les tubes récents", { decades: [2010, 2020] }),
  /* @__PURE__ */ theme("melange", "Grand mélange", "Chansons, films & séries", { kind: "tout" }),
];
