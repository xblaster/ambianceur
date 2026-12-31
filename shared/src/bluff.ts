// Bluff : logique pure, appelée par game.ts.
// Une question insolite, chacun invente une réponse, puis cherche la vraie parmi les mensonges.
import type { Deps, PlayerState, RoomState } from "./game";
import { BLUFF, type ClientMessage, type ErrorCode, type PublicBluff } from "./protocol";
import { sameWord } from "./undercover";

export interface BluffCard {
  text: string;
  truth: string;
  /** Autres formulations justes, refusées comme mensonges. */
  also?: readonly string[];
  /** Mensonges de secours, quand il manque des réponses. */
  decoys: readonly [string, string, string];
}

const c = (text: string, truth: string, decoys: BluffCard["decoys"], also?: readonly string[]): BluffCard => ({ text, truth, decoys, also });

export const BLUFF_CARDS: readonly BluffCard[] = [
  c("La licorne est l'animal national de ce pays.", "L'Écosse", ["L'Islande", "La Roumanie", "Le Bhoutan"]),
  c("En Suisse, la loi interdit d'en avoir un seul : il s'ennuierait.", "Un cochon d'Inde", ["Un hamster", "Un chat", "Un hérisson"], ["cobaye"]),
  c("Les crottes du wombat, un marsupial australien, ont cette forme.", "Un cube", ["Une étoile", "Un anneau", "Une spirale"], ["cubique", "carré", "dé"]),
  c("Le premier article vendu grâce à son code-barres, en 1974.", "Un paquet de chewing-gums", ["Une boîte de haricots", "Un rasoir jetable", "Un pot de moutarde"], ["chewing-gum", "chewing gum", "chewing gums"]),
  c("La nomophobie est la peur d'être privé de…", "Son téléphone portable", ["Son nom de famille", "Ses lunettes", "Son conjoint"], ["téléphone", "portable", "son téléphone", "smartphone"]),
  c("La coulrophobie est la peur des…", "Clowns", ["Couleurs vives", "Couloirs", "Coulis de tomate"], ["les clowns", "peur des clowns"]),
  c("Bien avant les jeux vidéo, l'entreprise Nintendo fabriquait…", "Des cartes à jouer", ["Des parapluies", "Des baguettes", "Des cerfs-volants"], ["cartes", "jeux de cartes"]),
  c("Avant les voitures de sport, Ferruccio Lamborghini construisait…", "Des tracteurs", ["Des machines à laver", "Des ascenseurs", "Des caravanes"]),
  c("Avant les voitures, la famille Peugeot vendait déjà cet objet de cuisine.", "Un moulin à café", ["Une cocotte en fonte", "Un gaufrier", "Un tire-bouchon"], ["moulin", "moulin à poivre", "moulins à café", "moulins à poivre"]),
  c("Le Viagra a d'abord été testé pour soigner…", "L'angine de poitrine", ["La calvitie", "Le mal de mer", "Les ronflements"], ["hypertension", "le cœur", "angine", "maladie du cœur"]),
  c("Le papier bulle a été imaginé en 1957 pour servir de…", "Papier peint", ["Matelas de camping", "Combinaison de plongée", "Jouet pour bébé"], ["tapisserie"]),
  c("En 1923, le jockey Frank Hayes gagne sa course. Il est pourtant…", "Mort", ["Endormi", "Assis à l'envers", "Sur le mauvais cheval"], ["décédé", "mort en selle"]),
  c("En 1932, l'armée australienne a perdu une « guerre » contre…", "Des émeus", ["Des kangourous", "Des moustiques", "Des surfeurs"], ["émeu", "emeus"]),
  c("La sueur de l'hippopotame est de cette couleur.", "Rouge", ["Verte", "Bleue", "Blanche"], ["rougeâtre", "rose"]),
  c("Dans les années 1830, aux États-Unis, le ketchup a été vendu comme…", "Médicament", ["Peinture", "Cirage", "Appât pour la pêche"], ["remède", "un remède"]),
  c("Les cendres de l'inventeur du tube Pringles reposent en partie dans…", "Un tube de Pringles", ["Un champ de patates", "Une friteuse", "Le mur de l'usine"], ["Pringles", "boîte de Pringles", "tube"]),
  c("En 1919, à Boston, une vague géante a fait 21 morts. Une vague de…", "Mélasse", ["Bière", "Lait", "Peinture"]),
  c("En 1518, à Strasbourg, des dizaines d'habitants n'arrivaient plus à s'arrêter de…", "Danser", ["Rire", "Éternuer", "Chanter"]),
  c("Cet objet figure sur le drapeau du Mozambique.", "Une kalachnikov", ["Un parapluie", "Une théière", "Un tambour"], ["fusil", "AK-47", "arme", "fusil d'assaut", "un livre", "une houe", "une étoile"]),
  c("Bluetooth doit son nom au surnom d'un…", "Roi viking", ["Dentiste danois", "Chien polaire", "Pirate norvégien"], ["roi", "roi danois", "viking", "roi du Danemark"]),
  c("En 1925, l'escroc Victor Lustig a vendu la tour Eiffel à un…", "Ferrailleur", ["Sultan", "Fabricant de jouets", "Directeur de cirque"], ["marchand de ferraille"]),
  c("Salvador Dalí a dessiné le logo de…", "Chupa Chups", ["Haribo", "La Vache qui rit", "Air France"], ["sucettes Chupa Chups"]),
  c("Les premiers passagers d'une montgolfière : un mouton, un coq et un…", "Canard", ["Curé", "Cochon", "Notaire"]),
  c("En 1963, la France a envoyé cet animal dans l'espace. Il en est revenu.", "Un chat", ["Un lapin", "Un escargot", "Une poule"], ["une chatte"]),
  c("Nils Olav, haut gradé de la garde royale norvégienne, est un…", "Manchot", ["Ours en peluche", "Enfant de 6 ans", "Bouc"], ["pingouin", "manchot royal"]),
  c("Au Japon, beaucoup de familles fêtent Noël en mangeant…", "Du poulet KFC", ["De la choucroute", "Une fondue", "Des crêpes"], ["KFC", "poulet frit", "poulet", "du KFC"]),
  c("Dans la Rome antique, les blanchisseurs lavaient les vêtements avec…", "De l'urine", ["Du vin blanc", "Du lait d'ânesse", "De la cendre d'olivier"], ["urine", "pipi", "du pipi"]),
  c("Selon une anecdote célèbre, Napoléon aurait dû fuir, en 1807, devant des…", "Lapins", ["Abeilles", "Oies", "Belles-mères"]),
  c("L'élan de l'astronome Tycho Brahe serait mort après avoir trop…", "Bu de bière", ["Mangé de choux", "Couru", "Regardé le soleil"], ["bu", "bu d'alcool", "bière"]),
  c("Une étude l'a montré : les vaches sont moins stressées avec leur…", "Meilleure amie", ["Musique préférée", "Vétérinaire", "Miroir"], ["copine", "amie", "meilleure copine"]),
  c("Le paresseux descend de son arbre environ une fois par semaine pour…", "Faire ses besoins", ["Se laver", "Changer de voisin", "Bronzer"], ["faire caca", "caca", "déféquer", "aller aux toilettes"]),
  c("La ville américaine de Boring, « ennuyeux », est jumelée avec un village écossais nommé…", "Dull, « terne »", ["Sleepy, « endormi »", "Rain, « pluie »", "Slow, « lent »"], ["Dull", "terne"]),
  c("Au championnat du monde de porter d'épouse, le vainqueur gagne le poids de sa femme en…", "Bière", ["Saumon", "Chocolat", "Pommes de terre"]),
  c("Chaque année, à Cooper's Hill en Angleterre, on dévale une colline derrière un…", "Fromage", ["Tonneau", "Cochon", "Facteur"]),
  c("Les cendres de celui qui a perfectionné le frisbee ont été transformées en…", "Frisbees", ["Balles de golf", "Feu d'artifice", "Sable de plage"], ["frisbee"]),
  c("En 1947, on a trouvé ceci coincé dans un ordinateur de Harvard en panne.", "Un papillon de nuit", ["Un sandwich", "Une fausse dent", "Une lettre d'amour"], ["papillon", "mite", "insecte"]),
  c("La toute première webcam, à Cambridge, servait à surveiller…", "Une cafetière", ["Un hamster", "Le parking", "La photocopieuse"], ["machine à café", "le café"]),
  c("L'un des tout premiers objets vendus sur eBay, en 1995 : un pointeur laser…", "Cassé", ["Volé", "En or", "Géant"], ["en panne", "qui ne marche pas"]),
  c("Au Danemark, à 25 ans et toujours célibataire, on se fait couvrir de…", "Cannelle", ["Beurre", "Plumes", "Confettis"]),
  c("En Finlande, le 14 février est surtout la fête de…", "L'amitié", ["La soupe", "La neige", "La belle-mère"], ["les amis", "des amis"]),
  c("Botaniquement, la banane est une…", "Baie", ["Racine", "Fleur", "Noix"]),
  c("Le vrai nom complet de la poupée Barbie.", "Barbara Millicent Roberts", ["Barbie Anne Johnson", "Beatrice Mary Mattel", "Barbara Joy Miller"], ["Barbara Roberts", "Barbara"]),
  c("Le mot « robot » vient d'un mot tchèque qui veut dire…", "Corvée", ["Homme de fer", "Sans âme", "Pantin"], ["travail", "travail forcé", "esclave", "servitude"]),
  c("La pieuvre en a trois.", "Cœurs", ["Estomacs", "Bouches", "Cerveaux"], ["cœur"]),
];

interface Option {
  text: string;
  truth: boolean;
  authors: string[];
}

export interface BluffState {
  round: number;
  total: number;
  step: PublicBluff["step"];
  card: number;
  lies: Record<string, string>;
  options: Option[];
  picks: Record<string, number>;
  /** Combien de fois le mensonge de chacun a été montré : départage les grands groupes. */
  shown: Record<string, number>;
  gains: Record<string, number>;
  scores: Record<string, number>;
  deadline: number | null;
}

const squash = (t: string) => t.replace(/(\d)[\s.]+(?=\d)/g, "$1");
const same = (a: string, b: string) => sameWord(squash(a), squash(b));
export const isTruth = (card: BluffCard, text: string) => [card.truth, ...(card.also ?? [])].some((t) => same(t, text));

function shuffle<T>(list: T[], deps: Deps): T[] {
  const bag = [...list];
  const out: T[] = [];
  while (bag.length) out.push(bag.splice(Math.floor(deps.random() * bag.length), 1)[0]!);
  return out;
}

export function startBluff(s: RoomState, now: number, deps: Deps) {
  s.bluff = {
    round: 0,
    total: BLUFF.rounds,
    step: "write",
    card: 0,
    lies: {},
    options: [],
    picks: {},
    shown: {},
    gains: {},
    scores: {},
    deadline: null,
  };
  s.phase = "play";
  openRound(s, s.bluff, now, deps);
}

function finish(s: RoomState) {
  s.phase = "end";
  s.endDeadline = null;
  s.paused = false;
}

function openRound(s: RoomState, b: BluffState, now: number, deps: Deps) {
  if (b.round >= b.total) return finish(s);
  if (s.usedBluffs.length >= BLUFF_CARDS.length) s.usedBluffs = [];
  const free = BLUFF_CARDS.map((_, i) => i).filter((i) => !s.usedBluffs.includes(i));
  b.card = free[Math.floor(deps.random() * free.length)]!;
  s.usedBluffs.push(b.card);
  b.round += 1;
  s.roundNumber = b.round;
  s.paused = false;
  Object.assign(b, {
    step: "write",
    lies: {},
    options: [],
    picks: {},
    gains: {},
    deadline: now + BLUFF.writeMs,
  } satisfies Partial<BluffState>);
}

function openVote(b: BluffState, now: number, deps: Deps) {
  const card = BLUFF_CARDS[b.card]!;
  const lies: Option[] = [];
  for (const [device, text] of Object.entries(b.lies)) {
    const twin = lies.find((o) => same(o.text, text));
    if (twin) twin.authors.push(device);
    else lies.push({ text, truth: false, authors: [device] });
  }
  // Grand groupe : on montre d'abord ceux qu'on a le moins vus.
  const seen = (o: Option) => Math.min(...o.authors.map((d) => b.shown[d] ?? 0));
  const kept = shuffle(lies, deps)
    .sort((x, y) => seen(x) - seen(y))
    .slice(0, BLUFF.maxLies);
  for (const o of kept) for (const d of o.authors) b.shown[d] = (b.shown[d] ?? 0) + 1;
  for (const text of shuffle([...card.decoys], deps)) {
    if (kept.length >= BLUFF.minLies) break;
    if (!kept.some((o) => same(o.text, text))) kept.push({ text, truth: false, authors: [] });
  }
  b.options = shuffle([...kept, { text: card.truth, truth: true, authors: [] }], deps);
  b.step = "vote";
  b.deadline = now + BLUFF.voteMs;
}

function reveal(b: BluffState, now: number) {
  const add = (d: string, n: number) => (b.gains[d] = (b.gains[d] ?? 0) + n);
  for (const [device, choice] of Object.entries(b.picks)) {
    const option = b.options[choice]!;
    if (option.truth) add(device, BLUFF.truthPoints);
    for (const author of option.authors) add(author, BLUFF.foolPoints);
  }
  for (const [d, n] of Object.entries(b.gains)) b.scores[d] = (b.scores[d] ?? 0) + n;
  b.step = "reveal";
  b.deadline = now + BLUFF.revealMs;
}

export function settleBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play" || b.step === "reveal") return;
  const done: Record<string, unknown> = b.step === "write" ? b.lies : b.picks;
  if (Object.keys(done).length === 0) return;
  if (s.players.some((p) => p.connections > 0 && done[p.deviceId] === undefined)) return;
  if (b.step === "write") openVote(b, now, deps);
  else reveal(b, now);
}

export function leaveBluff(s: RoomState, deviceId: string, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play") return;
  if (b.step === "write") delete b.lies[deviceId];
  if (b.step === "vote") delete b.picks[deviceId];
  settleBluff(s, now, deps);
}

export function tickBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff;
  if (!b || s.phase !== "play" || b.deadline === null || now < b.deadline) return;
  skipBluff(s, now, deps);
}

export function skipBluff(s: RoomState, now: number, deps: Deps) {
  const b = s.bluff!;
  if (b.step === "write") openVote(b, now, deps);
  else if (b.step === "vote") reveal(b, now);
  else openRound(s, b, now, deps);
}

export function stopBluff(s: RoomState): boolean {
  if (Object.keys(s.bluff!.scores).length === 0) return false;
  finish(s);
  return true;
}

export function handleBluff(s: RoomState, player: PlayerState, m: ClientMessage, now: number, deps: Deps): ErrorCode | null {
  const b = s.bluff;
  if (!b || s.phase !== "play") return "wrong_phase";
  if (m.type === "lie") {
    if (b.step !== "write") return "wrong_phase";
    const text = [...m.text.trim().replace(/\s+/g, " ")].slice(0, BLUFF.lieMax).join("");
    if (text === "") return "invalid_message";
    if (isTruth(BLUFF_CARDS[b.card]!, text)) return "too_true";
    b.lies[player.deviceId] = text.charAt(0).toUpperCase() + text.slice(1);
  } else if (m.type === "pick") {
    if (b.step !== "vote") return "wrong_phase";
    const option = b.options[m.choice];
    if (!option || option.authors.includes(player.deviceId)) return "invalid_message";
    b.picks[player.deviceId] = m.choice;
  } else return "wrong_phase";
  settleBluff(s, now, deps);
  return null;
}

export function publicBluff(s: RoomState, deviceId: string): PublicBluff | null {
  const b = s.bluff;
  if (!b) return null;
  const done: Record<string, unknown> = b.step === "write" ? b.lies : b.picks;
  const ids = (devices: string[]) => s.players.filter((p) => devices.includes(p.deviceId)).map((p) => p.id);
  const mine = b.options.findIndex((o) => o.authors.includes(deviceId));
  return {
    step: b.step,
    round: b.round,
    total: b.total,
    question: BLUFF_CARDS[b.card]!.text,
    deadline: b.deadline,
    doneIds: ids(Object.keys(done)),
    options: b.options.map((o) => o.text),
    yourLie: b.lies[deviceId] ?? null,
    yourOption: mine < 0 ? null : mine,
    yourPick: b.picks[deviceId] ?? null,
    results:
      b.step === "reveal"
        ? b.options.map((o, i) => ({
            text: o.text,
            truth: o.truth,
            authorIds: ids(o.authors),
            voterIds: ids(Object.keys(b.picks).filter((d) => b.picks[d] === i)),
          }))
        : [],
    gains: s.players.filter((p) => b.gains[p.deviceId]).map((p) => ({ playerId: p.id, points: b.gains[p.deviceId]! })),
    scores: s.players
      .map((p) => ({ playerId: p.id, pseudo: p.pseudo, avatar: p.avatar, points: b.scores[p.deviceId] ?? 0 }))
      .sort((x, y) => y.points - x.points || x.pseudo.localeCompare(y.pseudo, "fr")),
  };
}
