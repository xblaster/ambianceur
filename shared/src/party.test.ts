import { BLUFF_CARDS, isTruth } from "./bluff";
import { SONGS } from "./blind/songs.js";
import { blindPool, pickOptions } from "./blind";
import { BLIND_THEMES } from "./blind/themes";
import { createRoom, nextDeadline, reduce, toPublicState, type Deps, type RoomState } from "./game";
import { BLIND_TIMES, BLUFF, DURATIONS, UNDERCOVER_LIMITS, WAVE, type ClientMessage, type Game } from "./protocol";
import { sameWord, undercoverRoles } from "./undercover";
import { parseClientMessage } from "./validate";
import { WAVE_CARDS, wavePoints } from "./wave";
import { WORD_PAIRS } from "./words";

const URL_OK = "https://audio-ssl.itunes.apple.com/itunes-assets/x/y.m4a";

/** Hasard reproductible (mulberry32). */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function room(game: Game, count: number, seed = 1) {
  let n = 0;
  const deps: Deps = { deck: [], random: rng(seed), newId: () => `id${++n}` };
  let state: RoomState = createRoom("ABCD", 0, game);
  let now = 0;
  let errors: string[] = [];
  const apply = (event: Parameters<typeof reduce>[1]) => {
    const r = reduce(state, event, deps);
    state = r.state;
    errors = r.errors.map((e) => e.code);
  };
  const devices = Array.from({ length: count }, (_, i) => `device-${i}`);
  const api = {
    devices,
    get s() {
      return state;
    },
    get errors() {
      return errors;
    },
    join: (d: string) => apply({ type: "connect", now, profile: { deviceId: d, pseudo: d, avatar: "🙂" } }),
    leave: (d: string) => apply({ type: "disconnect", now, deviceId: d }),
    send: (d: string, message: ClientMessage) => apply({ type: "message", now, deviceId: d, message }),
    wait(ms: number) {
      now += ms;
      apply({ type: "tick", now });
    },
    view: (d: string) => toPublicState(state, d, now, []),
    host: () => state.hostDeviceId!,
    ready: () => api.send(api.host(), { type: "blindReady", token: state.blind!.token, url: URL_OK }),
    answer: (d: string, good: boolean) => {
      const b = state.blind!;
      api.send(d, { type: "blindAnswer", token: b.token, choice: good ? b.correct : (b.correct + 1) % 4 });
    },
  };
  devices.forEach(api.join);
  return api;
}

describe("changement de jeu dans la salle", () => {
  it("est réservé à l'hôte et au lobby", () => {
    const r = room("questions", 3);
    r.send("device-1", { type: "setGame", game: "blind" });
    expect(r.errors).toEqual(["forbidden"]);
    r.send("device-0", { type: "setGame", game: "undercover" });
    expect(r.view("device-2").game).toBe("undercover");
    r.send("device-0", { type: "start" });
    expect(r.s.phase).toBe("play");
    r.send("device-0", { type: "setGame", game: "blind" });
    expect(r.errors).toEqual(["wrong_phase"]);
  });

  it("applique le minimum de joueurs de chaque jeu", () => {
    const r = room("undercover", 2);
    expect(r.view("device-0")).toMatchObject({ canStart: false, missingPlayers: 1 });
    r.send("device-0", { type: "setGame", game: "blind" });
    expect(r.view("device-0")).toMatchObject({ canStart: true, missingPlayers: 0 });
  });

  it("refuse les messages mal formés et les adresses audio étrangères", () => {
    const parse = (m: unknown) => parseClientMessage(JSON.stringify(m));
    expect(parse({ type: "setGame", game: "poker" })).toBeNull();
    expect(parse({ type: "blindReady", token: 1, url: URL_OK })).not.toBeNull();
    for (const url of [
      "https://evil.com/a.m4a",
      "http://audio-ssl.itunes.apple.com/a.m4a",
      "https://evil.com/.itunes.apple.com/a",
      "https://itunes.apple.com.evil.com/a",
      "https://evil.com#a.itunes.apple.com/a",
      "https://x@evil.com/audio.itunes.apple.com/",
    ])
      expect(parse({ type: "blindReady", token: 1, url })).toBeNull();
    expect(parse({ type: "blindAnswer", token: 1, choice: 4 })).toBeNull();
    expect(parse({ type: "setBlind", settings: { theme: "x", level: "tubes", mode: "choix", rounds: 10 } })).toBeNull();
    expect(parse({ type: "setUndercover", settings: { undercovers: 99, white: true } })).toBeNull();
  });
});

describe("blind test", () => {
  it("chaque thème remplit une partie courte, à tous les niveaux proposés", () => {
    for (const t of BLIND_THEMES) {
      for (const level of ["tubes", "melange", "pointu"] as const) {
        const size = blindPool({ theme: t.id, level }).length;
        expect([t.id, level, size > 0]).toEqual([t.id, level, true]);
      }
      expect(blindPool({ theme: t.id, level: "melange" }).length).toBeGreaterThanOrEqual(30);
    }
  });

  it("propose quatre réponses distinctes dont une seule bonne, pour tout le catalogue", () => {
    const random = rng(7);
    for (const song of SONGS) {
      const { options, correct } = pickOptions(song, random);
      expect(options).toHaveLength(4);
      expect(new Set(options.map((o) => `${o.label}|${o.sub}`)).size).toBe(4);
      expect(options[correct]!.label).toBe(song.work ?? song.title);
      // Un seul titre du bon artiste (ou une seule fois l'œuvre) : sinon la question serait ambiguë.
      expect(options.filter((o) => (song.work ? o.label === song.work : o.sub === song.artist))).toHaveLength(1);
    }
  });

  it("ne révèle la réponse à personne avant la fin de la manche", () => {
    const r = room("blind", 3);
    r.send("device-0", { type: "start" });
    const song = SONGS.find((s) => s.id === r.s.blind!.songId)!;
    expect(r.view("device-0").blind!.search).toMatchObject({ title: song.title });
    expect(JSON.stringify(r.view("device-1"))).not.toContain(JSON.stringify(song.title));
    r.ready();
    for (const d of r.devices) expect(r.view(d).blind).toMatchObject({ answer: null, correct: null, search: null, gains: [] });
    r.answer("device-1", true);
    expect(r.view("device-1").blind).toMatchObject({ correct: null, answer: null });
    expect(r.view("device-2").blind!.answeredIds).toHaveLength(1);
  });

  it("donne plus de points aux plus rapides et enchaîne jusqu'au classement", () => {
    const r = room("blind", 3);
    r.send("device-0", { type: "setBlind", settings: { theme: "80", level: "tubes", mode: "choix", rounds: 5 } });
    r.send("device-0", { type: "start" });
    const songs = new Set<string>();
    for (let i = 1; i <= 5; i++) {
      expect(r.s.blind).toMatchObject({ round: i, step: "loading" });
      songs.add(r.s.blind!.songId);
      r.ready();
      r.answer("device-0", true);
      r.wait(10_000);
      r.answer("device-1", true);
      r.answer("device-1", false); // premier choix définitif
      r.answer("device-2", false);
      expect(r.s.blind!.step).toBe("reveal");
      r.wait(BLIND_TIMES.revealMs);
    }
    expect(songs.size).toBe(5);
    expect(r.s.phase).toBe("end");
    const scores = r.view("device-2").blind!.scores;
    expect(scores.map((x) => x.pseudo)).toEqual(["device-0", "device-1", "device-2"]);
    expect(scores[0]!.points).toBe(100);
    expect(scores[1]!.points).toBeLessThan(100);
    expect(scores[2]!.points).toBe(0);
    // Les résultats restent affichés, puis revanche sans repasser par le lobby.
    r.wait(600_000);
    expect(r.s.phase).toBe("end");
    r.send("device-0", { type: "start" });
    expect(r.s.blind).toMatchObject({ round: 1, scores: {} });
    expect(songs.has(r.s.blind!.songId)).toBe(false);
  });

  it("remplace un extrait introuvable, ignore les messages périmés et s'arrête sans son", () => {
    const r = room("blind", 2);
    r.send("device-0", { type: "start" });
    const { token, songId } = r.s.blind!;
    r.send("device-0", { type: "blindMissing", token });
    expect(r.s.blind).toMatchObject({ round: 1, step: "loading" });
    expect(r.s.blind!.songId).not.toBe(songId);
    r.send("device-0", { type: "blindReady", token, url: URL_OK });
    expect(r.s.blind!.step).toBe("loading");
    for (let i = 0; i < 4; i++) r.wait(BLIND_TIMES.loadingMs);
    expect(r.s).toMatchObject({ phase: "end", notice: { kind: "no_sound" } });
  });

  it("buzzer : un seul joueur répond, l'hôte arbitre, une erreur bloque pour la manche", () => {
    const r = room("blind", 3);
    r.send("device-0", { type: "setBlind", settings: { theme: "tout", level: "melange", mode: "buzzer", rounds: 5 } });
    r.send("device-0", { type: "start" });
    r.ready();
    const buzz = (d: string) => r.send(d, { type: "buzz", token: r.s.blind!.token });
    buzz("device-0");
    expect(r.s.blind!.step).toBe("playing");
    buzz("device-1");
    buzz("device-2");
    expect(r.s.blind!.buzzer).toBe("device-1");
    expect(r.view("device-0").blind!.answer).not.toBeNull();
    expect(r.view("device-1").blind!.answer).toBeNull();
    r.wait(120_000); // le chrono est arrêté pendant la réponse
    expect(r.s.blind!.step).toBe("buzzed");
    r.send("device-1", { type: "judge", correct: true });
    expect(r.errors).toEqual(["forbidden"]);
    r.send("device-0", { type: "judge", correct: false });
    buzz("device-1");
    expect(r.s.blind!.step).toBe("playing");
    buzz("device-2");
    r.send("device-0", { type: "judge", correct: true });
    expect(r.s.blind).toMatchObject({ step: "reveal", scores: { "device-2": 10 } });
  });

  it("garde les points d'un joueur coupé plus de 30 s et passe la main si l'hôte disparaît", () => {
    const r = room("blind", 3);
    r.send("device-0", { type: "start" });
    r.ready();
    r.answer("device-0", true);
    r.leave("device-0");
    r.answer("device-1", false);
    r.answer("device-2", false);
    r.wait(DURATIONS.disconnectGraceMs);
    expect(r.host()).toBe("device-1");
    expect(r.view("device-1").blind!.search).not.toBeNull();
    r.join("device-0");
    expect(r.view("device-0").blind!.scores.find((x) => x.pseudo === "device-0")!.points).toBe(20);
    expect(r.s.players).toHaveLength(3);
  });
});

describe("undercover", () => {
  const seatOf = (r: ReturnType<typeof room>, role: string) => r.s.undercover!.seats.filter((x) => x.role === role);
  const speakAll = (r: ReturnType<typeof room>) => {
    while (r.s.undercover!.step === "clues") {
      const id = r.view("device-0").undercover!.speakerId;
      r.send(r.s.undercover!.seats.find((x) => x.id === id)!.deviceId, { type: "clue", text: "indice" });
      expect(r.errors).toEqual([]);
    }
  };
  /** Tous les vivants accusent `id` (la cible accuse quelqu'un d'autre). */
  const accuse = (r: ReturnType<typeof room>, id: string) => {
    speakAll(r);
    const u = r.s.undercover!;
    const living = u.seats.filter((x) => !x.out);
    const other = living.find((x) => x.id !== id)!.id;
    for (const x of living) r.send(x.deviceId, { type: "accuse", playerId: x.id === id ? other : id });
    expect(r.s.undercover!.lastVote!.outId).toBe(id);
  };

  it("propose des paires uniques, avec deux mots distincts", () => {
    expect(WORD_PAIRS.length).toBeGreaterThanOrEqual(200);
    for (const [a, b] of WORD_PAIRS) expect([a, b, sameWord(a, b)]).toEqual([a, b, false]);
  });

  it("garde toujours plus de civils que d'intrus", () => {
    for (let n = 3; n <= 30; n++)
      for (let undercovers = 0; undercovers <= 5; undercovers++)
        for (const white of [true, false]) {
          const c = undercoverRoles(n, { undercovers, white });
          expect(c.civil + c.undercover + c.white).toBe(n);
          expect(c.undercover).toBeGreaterThanOrEqual(1);
          expect(c.civil).toBeGreaterThan(c.undercover + c.white);
        }
  });

  it("ne divulgue ni rôle ni mot des autres, et ne fait jamais commencer Mister White", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = room("undercover", 6, seed);
      r.send("device-0", { type: "start" });
      const { civilWord, undercoverWord, seats } = r.s.undercover!;
      expect(seats[0]!.role).not.toBe("white");
      for (const seat of seats) {
        const view = r.view(seat.deviceId);
        const json = JSON.stringify(view.undercover);
        expect(view.undercover!.seats.every((x) => x.role === null)).toBe(true);
        expect(view.undercover!.result).toBeNull();
        expect(json.includes(JSON.stringify(civilWord))).toBe(seat.role === "civil");
        expect(json.includes(JSON.stringify(undercoverWord))).toBe(seat.role === "undercover");
        expect(view.undercover!.you.isWhite).toBe(seat.role === "white");
      }
    }
  });

  it("fait gagner les civils quand l'intrus est trouvé", () => {
    const r = room("undercover", 4);
    r.send("device-0", { type: "start" });
    accuse(r, seatOf(r, "undercover")[0]!.id);
    expect(r.view("device-0").undercover!.step).toBe("out");
    r.wait(UNDERCOVER_LIMITS.outMs);
    expect(r.s.phase).toBe("end");
    const u = r.view("device-0").undercover!;
    expect(u.result!.winner).toBe("civils");
    expect(u.seats.every((x) => x.role !== null)).toBe(true);
    expect(u.scores.map((x) => x.points)).toEqual([2, 2, 2, 0]);
  });

  it("fait gagner les intrus quand il ne reste qu'un civil", () => {
    const r = room("undercover", 3);
    r.send("device-0", { type: "start" });
    accuse(r, seatOf(r, "civil")[0]!.id);
    r.wait(UNDERCOVER_LIMITS.outMs);
    expect(r.s.undercover!.result!.winner).toBe("infiltres");
  });

  it("laisse une dernière chance à Mister White éliminé", () => {
    for (const good of [true, false]) {
      const r = room("undercover", 6);
      r.send("device-0", { type: "start" });
      const white = seatOf(r, "white")[0]!;
      accuse(r, white.id);
      r.wait(UNDERCOVER_LIMITS.outMs);
      expect(r.s.undercover!.step).toBe("guess");
      r.send(white.deviceId, { type: "guess", text: good ? `le ${r.s.undercover!.civilWord.toUpperCase()}s` : "n'importe quoi" });
      if (good) expect(r.s.undercover!.result!.winner).toBe("white");
      else expect(r.s.undercover).toMatchObject({ step: "clues", turn: 2 });
    }
  });

  it("fait revoter les ex aequo une fois, puis n'élimine personne", () => {
    const r = room("undercover", 4);
    r.send("device-0", { type: "start" });
    speakAll(r);
    const [a, b, c, d] = r.s.undercover!.seats;
    const vote = () => {
      r.send(a!.deviceId, { type: "accuse", playerId: b!.id });
      r.send(b!.deviceId, { type: "accuse", playerId: a!.id });
      r.send(c!.deviceId, { type: "accuse", playerId: a!.id });
      r.send(d!.deviceId, { type: "accuse", playerId: b!.id });
    };
    vote();
    expect(r.s.undercover).toMatchObject({ step: "vote", revote: true });
    r.send(a!.deviceId, { type: "accuse", playerId: c!.id });
    expect(r.errors).toEqual(["invalid_message"]);
    vote();
    expect(r.s.undercover).toMatchObject({ step: "out", lastVote: { outId: null } });
    r.wait(UNDERCOVER_LIMITS.outMs);
    expect(r.s.undercover).toMatchObject({ step: "clues", turn: 2 });
  });

  it("rend sa place, son mot et son rôle à un téléphone resté verrouillé", () => {
    const r = room("undercover", 5);
    r.send("device-0", { type: "start" });
    const before = r.view("device-3").undercover!.you;
    r.leave("device-3");
    r.wait(180_000);
    // Aucune échéance passée ne doit rester en boucle.
    expect(nextDeadline(r.s)).toBeNull();
    r.join("device-3");
    expect(r.view("device-3").undercover!.you).toEqual(before);
  });

  it("n'attend pas le vote d'un absent et gère une exclusion", () => {
    const r = room("undercover", 5);
    r.send("device-0", { type: "start" });
    speakAll(r);
    const kicked = r.s.undercover!.seats.find((x) => x.role === "civil" && x.deviceId !== "device-0")!;
    r.send("device-0", { type: "kick", playerId: kicked.id });
    expect(r.view("device-0").undercover!.seats.find((x) => x.id === kicked.id)).toMatchObject({ out: true, role: "civil" });
    const living = r.s.undercover!.seats.filter((x) => !x.out);
    r.leave(living[3]!.deviceId);
    for (const x of living.slice(0, 3)) r.send(x.deviceId, { type: "accuse", playerId: living.find((y) => y !== x)!.id });
    expect(r.s.undercover!.step).toBe("out");
  });

  it("refuse le mot secret comme indice et les coups hors tour", () => {
    const r = room("undercover", 4);
    r.send("device-0", { type: "start" });
    const [first, second] = r.s.undercover!.seats;
    r.send(second!.deviceId, { type: "clue", text: "a" });
    expect(r.errors).toEqual(["wrong_phase"]);
    r.send(first!.deviceId, { type: "clue", text: r.view(first!.deviceId).undercover!.you.word!.toLowerCase() });
    expect(r.errors).toEqual(["invalid_clue"]);
    r.send(first!.deviceId, { type: "clue", text: "" });
    expect(r.s.undercover!.spoken).toEqual([first!.deviceId]);
  });

  it("met les retardataires en spectateurs jusqu'à la partie suivante", () => {
    const r = room("undercover", 3);
    r.send("device-0", { type: "start" });
    r.join("device-late");
    expect(r.view("device-late").undercover!.you).toMatchObject({ playing: false, word: null });
    r.send("device-0", { type: "stop" });
    r.wait(DURATIONS.endMs);
    expect(r.s.phase).toBe("lobby");
    r.send("device-0", { type: "start" });
    expect(r.view("device-late").undercover!.you.playing).toBe(true);
  });
});

describe("longueur d'onde", () => {
  it("compte les points selon l'écart, avec des échelles uniques", () => {
    expect([0, 4, 5, 10, 11, 18, 19].map((d) => wavePoints(50, 50 + d))).toEqual([4, 4, 3, 3, 2, 2, 0]);
    expect(new Set(WAVE_CARDS.map((c) => c.join("|"))).size).toBe(WAVE_CARDS.length);
  });

  it("chacun guide, la cible reste secrète, la partie va au bout", () => {
    const r = room("wave", 3);
    r.send("device-0", { type: "start" });
    const guides: string[] = [];
    for (let i = 1; i <= 6; i++) {
      const w = r.s.wave!;
      guides.push(w.guide);
      const others = r.devices.filter((d) => d !== w.guide);
      expect(r.view(w.guide).wave!.target).toBe(w.target);
      r.send(others[0]!, { type: "clue", text: "triche" });
      expect(r.errors).toEqual(["wrong_phase"]);
      r.send(w.guide, { type: "clue", text: "un café" });
      r.send(others[0]!, { type: "place", value: w.target });
      expect(r.view(others[1]!).wave).toMatchObject({ target: null, guesses: [], step: "guess" });
      r.send(others[1]!, { type: "place", value: w.target > 50 ? 0 : 100 });
      expect(r.s.wave).toMatchObject({ step: "reveal", gains: { [others[0]!]: 4, [others[1]!]: 0, [w.guide]: 2 } });
      r.wait(WAVE.revealMs);
    }
    for (const d of r.devices) expect(guides.filter((g) => g === d)).toHaveLength(2);
    expect(r.s.phase).toBe("end");
  });

  it("n'attend pas un absent, et remplace un guide exclu ou passé", () => {
    const r = room("wave", 5);
    r.send("device-0", { type: "start" });
    const first = r.s.wave!.guide;
    r.send("device-0", { type: "skip" });
    expect(r.s.wave).toMatchObject({ round: 1, step: "clue" });
    expect(r.s.wave!.guide).not.toBe(first);
    if (r.s.wave!.guide === "device-0") r.send("device-0", { type: "skip" });
    const guide = r.s.players.find((p) => p.deviceId === r.s.wave!.guide)!;
    r.send("device-0", { type: "kick", playerId: guide.id });
    expect(r.s.wave).toMatchObject({ round: 1, step: "clue" });
    expect(r.s.wave!.guide).not.toBe(guide.deviceId);
    r.send(r.s.wave!.guide, { type: "clue", text: "" });
    const others = r.s.players.map((p) => p.deviceId).filter((d) => d !== r.s.wave!.guide);
    r.send(others[0]!, { type: "place", value: 1 });
    r.send(others[1]!, { type: "place", value: 1 });
    expect(r.s.wave!.step).toBe("guess");
    r.leave(others[2]!);
    expect(r.s.wave!.step).toBe("reveal");
  });
});

describe("bluff", () => {
  it("a des questions uniques, dont aucun mensonge de secours n'est vrai", () => {
    expect(new Set(BLUFF_CARDS.map((c) => c.text)).size).toBe(BLUFF_CARDS.length);
    for (const c of BLUFF_CARDS) {
      expect(c.truth.length).toBeLessThanOrEqual(BLUFF.lieMax);
      expect(c.decoys.filter((d) => isTruth(c, d))).toEqual([]);
      expect(new Set(c.decoys).size).toBe(3);
      for (const d of c.decoys) expect(d.length).toBeLessThanOrEqual(BLUFF.lieMax);
      expect(c.text.length).toBeLessThanOrEqual(110);
    }
  });

  it("refuse la vraie réponse, cache les auteurs, compte vérité et pièges", () => {
    const r = room("bluff", 3);
    r.send("device-0", { type: "start" });
    const card = BLUFF_CARDS[r.s.bluff!.card]!;
    r.send("device-0", { type: "lie", text: card.truth.toUpperCase() });
    expect(r.errors).toEqual(["too_true"]);
    r.send("device-0", { type: "lie", text: "  un   zèbre " });
    r.send("device-1", { type: "lie", text: "Zèbres" });
    expect(r.view("device-2").bluff).toMatchObject({ step: "write", yourLie: null, options: [], results: [] });
    expect(JSON.stringify(r.view("device-2"))).not.toMatch(/z[eè]bre/i);
    r.send("device-2", { type: "lie", text: "Une moufle" });
    const { options } = r.s.bluff!;
    // Deux mensonges identiques fusionnent, le jeu complète à trois.
    expect(options).toHaveLength(4);
    const at = (t: string) => options.findIndex((o) => o.text === t);
    const truth = at(card.truth);
    expect(r.view("device-1").bluff).toMatchObject({ step: "vote", yourOption: at("Un zèbre"), results: [], gains: [] });
    r.send("device-1", { type: "pick", choice: at("Un zèbre") });
    expect(r.errors).toEqual(["invalid_message"]);
    r.send("device-0", { type: "pick", choice: truth });
    r.send("device-1", { type: "pick", choice: at("Une moufle") });
    r.send("device-2", { type: "pick", choice: at("Un zèbre") });
    expect(r.s.bluff).toMatchObject({ step: "reveal", scores: { "device-0": 3, "device-1": 1, "device-2": 1 } });
    r.send("device-0", { type: "pause" });
    r.wait(BLUFF.revealMs);
    expect(r.s.bluff!.step).toBe("reveal");
    r.send("device-0", { type: "resume" });
    expect(r.s.bluff).toMatchObject({ round: 2, step: "write" });
  });

  it("avance seul jusqu'au bout si personne ne répond, et n'attend pas un absent", () => {
    const r = room("bluff", 3);
    r.send("device-0", { type: "start" });
    r.send("device-0", { type: "lie", text: "abc" });
    r.send("device-1", { type: "lie", text: "def" });
    r.leave("device-2");
    expect(r.s.bluff!.step).toBe("vote");
    for (let i = 0; i < BLUFF.rounds * 3 && r.s.phase === "play"; i++) r.wait(BLUFF.writeMs);
    expect(r.s.phase).toBe("end");
    expect(nextDeadline(r.s)).toBeNull();
  });

  it("à 30 joueurs, montre sept mensonges et fait tourner les auteurs", () => {
    const r = room("bluff", 30);
    r.send("device-0", { type: "start" });
    for (let i = 0; i < 4; i++) {
      r.devices.forEach((d, n) => r.send(d, { type: "lie", text: `mensonge numéro ${n}x` }));
      expect(r.s.bluff!.options).toHaveLength(8);
      r.send("device-0", { type: "skip" });
      r.send("device-0", { type: "skip" });
    }
    expect(Object.keys(r.s.bluff!.shown)).toHaveLength(28);
  });
});
