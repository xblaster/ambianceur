// Ordre des chansons : un hasard qui alterne. Un vrai hasard fait des paquets (trois raps de suite, le même chanteur
// deux fois) et ça s'entend. Ici, chaque chanson est tirée parmi toutes celles qui restent, au plus faible malus :
// artiste entendu récemment, langue, style ou époque qui se répètent. Une part de hasard départage, donc deux parties
// ne se ressemblent pas. Aucune règle ne bloque : si un thème ne laisse pas le choix, on prend le moins répétitif.
// Fonctions pures (pas de DOM) : testées par scripts/check.mjs.

const ARTIST_GAP = 40; // chansons entre deux passages du même artiste (moins dans un petit thème)
const HISTORY = 60; // dernières écoutes prises en compte au début d'une partie
const MEMORY = 0.9; // oubli progressif des proportions entendues
const JITTER = 9;

const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Même voix sous plusieurs noms : groupe et chanteur solo.
const SAME_VOICE = [
  ["wham", "george-michael"],
  ["the-beatles", "john-lennon"],
  ["sexion-d-assaut", "maitre-gims", "black-m", "maska"],
  ["iam", "shurik-n"],
  ["orelsan", "casseurs-flowters"],
  ["fonky-family", "le-rat-luciano"],
  ["113", "mokobe", "mafia-k-1-fry"],
  ["ministere-a-m-e-r", "stomy-bugsy", "passi"],
  ["louise-attaque", "gaetan-roussel", "tarmac"],
  ["elli-et-jacno", "elli-medeiros", "jacno"],
  ["stone-et-charden", "eric-charden"],
  ["daft-punk", "stardust"],
];
const VOICE = new Map(SAME_VOICE.flatMap((names) => names.map((n) => [n, names[0]])));

const decadeOf = (y) => (y < 1960 ? 1950 : Math.floor(y / 10) * 10);

/** Ce qui ne doit pas revenir trop vite : chaque artiste crédité, l'œuvre, le titre (reprises). */
function keysOf(s) {
  const people = s.artist.split(/\s*(?:,|&)\s*/).map(slug).filter(Boolean);
  const keys = people.map((p) => `a:${VOICE.get(p) ?? p}`);
  if (s.work) keys.push(`w:${slug(s.work)}`);
  else keys.push(`t:${slug(s.title)}`);
  return [...new Set(keys)];
}

/** Époque : la décennie ; dans un thème d'une ou deux décennies, des tranches de 3 ans. */
function eraFn(songs) {
  const wide = new Set(songs.map((s) => decadeOf(s.year))).size > 2;
  return (s) => (wide ? decadeOf(s.year) : Math.floor(s.year / 3));
}

// Pour chaque critère : malus si identique à la précédente, l'avant-dernière, etc. ; `run` = malus au-delà de 2 de suite ;
// `share` = force du rappel vers la proportion du thème ; `flat` < 1 = les catégories rares passent un peu plus souvent ;
// `luck` = hasard sur la catégorie elle-même (sans lui, français et anglais alterneraient à coup sûr : trop prévisible).
const RULES = {
  lang: { near: [2], run: 90, share: 5, flat: 1, luck: 12 },
  style: { near: [45, 12, 6], run: 0, share: 5, flat: 0.9, luck: 8 },
  era: { near: [30, 9, 3], run: 0, share: 4, flat: 1, luck: 8 },
  type: { near: [0], run: 0, share: 12, flat: 0.5, luck: 10 },
};
const DIMS = Object.keys(RULES);

function mixer(all, random) {
  const era = eraFn(all);
  const info = new Map();
  const infoOf = (s) => {
    let t = info.get(s.id);
    if (!t) {
      const screen = s.kind !== "chanson";
      t = {
        keys: keysOf(s),
        lang: screen ? null : s.origin, // musique de film : pas de langue
        style: screen ? (s.tags?.[0] ?? "ecran") : s.style,
        era: era(s),
        type: screen ? "ecran" : "chanson",
      };
      info.set(s.id, t);
    }
    return t;
  };
  const artists = new Set(all.flatMap((s) => infoOf(s).keys.filter((k) => k.startsWith("a:"))));
  const gap = Math.min(ARTIST_GAP, Math.floor(artists.size / 2));
  const last = new Map(); // clé -> position de la dernière écoute
  const recent = []; // dernières écoutes, la plus récente d'abord
  const heard = Object.fromEntries(DIMS.map((d) => [d, new Map()])); // fréquence récente de chaque catégorie
  let n = 0;

  const record = (s) => {
    const t = infoOf(s);
    for (const k of t.keys) last.set(k, n);
    recent.unshift(t);
    recent.length = Math.min(recent.length, 4);
    for (const d of DIMS) {
      for (const [k, v] of heard[d]) heard[d].set(k, v * MEMORY);
      heard[d].set(t[d], (heard[d].get(t[d]) ?? 0) + 1);
    }
    n++;
  };

  /** Malus de chaque catégorie pour la prochaine place, selon ce qui reste à passer. */
  const categoryCosts = (left) => {
    const costs = {};
    for (const d of DIMS) {
      const rule = RULES[d];
      const weights = [...left[d]].filter(([, c]) => c > 0).map(([k, c]) => [k, c ** rule.flat]);
      const sum = weights.reduce((a, [, w]) => a + w, 0);
      costs[d] = new Map(
        weights.map(([k, w]) => {
          const expected = w / sum / (1 - MEMORY);
          let cost = random() * rule.luck + rule.share * Math.min(3, (heard[d].get(k) ?? 0) / expected - 1);
          if (k !== null) {
            rule.near.forEach((p, i) => (cost += recent[i]?.[d] === k ? p : 0));
            if (recent[0]?.[d] === k && recent[1]?.[d] === k) cost += rule.run;
          }
          return [k, cost];
        }),
      );
    }
    return costs;
  };

  const order = (songs) => {
    const rest = songs.map((s) => ({ s, t: infoOf(s) }));
    const left = Object.fromEntries(DIMS.map((d) => [d, new Map()]));
    for (const { t } of rest) for (const d of DIMS) left[d].set(t[d], (left[d].get(t[d]) ?? 0) + 1);
    const out = [];
    while (rest.length) {
      const costs = categoryCosts(left);
      let best = 0;
      let bestCost = Infinity;
      for (let i = 0; i < rest.length; i++) {
        const { t } = rest[i];
        let cost = costs.lang.get(t.lang) + costs.style.get(t.style) + costs.era.get(t.era) + costs.type.get(t.type);
        if (cost >= bestCost) continue;
        cost += random() * JITTER;
        for (const k of t.keys) {
          const since = n - (last.get(k) ?? -Infinity);
          if (since <= gap) cost += 100 + 200 * (1 - since / (gap + 1));
        }
        if (cost < bestCost) [best, bestCost] = [i, cost];
      }
      const { s, t } = rest[best];
      rest[best] = rest.at(-1);
      rest.pop();
      for (const d of DIMS) left[d].set(t[d], left[d].get(t[d]) - 1);
      record(s);
      out.push(s);
    }
    return out;
  };
  return { record, order };
}

/**
 * Paquet d'une partie (identifiants). played : écoutes passées, la plus récente à la fin.
 * D'abord les chansons jamais entendues, puis les autres, des plus anciennes aux plus récentes.
 */
export function buildDeck(songs, played, byId, random = Math.random) {
  const rank = new Map(played.map((id, i) => [id, i]));
  const mix = mixer(songs, random);
  for (const id of played.slice(-HISTORY)) if (byId.has(id)) mix.record(byId.get(id));
  const deck = mix.order(songs.filter((s) => !rank.has(s.id)));
  const seen = songs.filter((s) => rank.has(s.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
  const size = Math.max(10, Math.ceil(seen.length / 4));
  for (let i = 0; i < seen.length; i += size) deck.push(...mix.order(seen.slice(i, i + size)));
  return deck.map((s) => s.id);
}

/** Remet en ordre la suite d'une partie déjà commencée, sans toucher à la chanson en cours ni aux précédentes. */
export function reorderRest(deck, index, played, byId, random = Math.random) {
  const done = deck.slice(0, index + 1);
  const rest = deck.slice(index + 1).map((id) => byId.get(id)).filter(Boolean);
  const context = [...played.filter((id) => !done.includes(id)), ...done];
  return [...done, ...buildDeck(rest, context, byId, random)];
}
