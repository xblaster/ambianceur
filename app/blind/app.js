// Blind test : un seul appareil, tenu par l'animateur. La musique joue, quelqu'un pense avoir trouvé,
// on touche « Révéler » : titre, artiste et année s'affichent pour tout le monde.
import "@fontsource-variable/anybody/wdth.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./styles.css";
import { SONGS } from "@ambianceur/shared/blind/songs";
import { buildDeck, reorderRest } from "@ambianceur/shared/blind/deck";
import { BLIND_THEMES as THEMES, DECADES } from "@ambianceur/shared";
import * as music from "./music.js";
import * as fx from "./fx.js";

const DECADE_LABEL = (d) => (d === 1950 ? "< 1960" : d < 2000 ? `${String(d).slice(2)}'s` : `${d}`);
const ORIGINS = { all: "Tout", fr: "Français", int: "International" };
const KINDS = { chanson: "Chansons", ecran: "Films & séries", tout: "Les deux" };
// Difficulté (chansons seulement) : « pointu » = artistes sans aucun tube dans la liste, souvent d'un seul succès.
const LEVELS = { tubes: "Tubes", melange: "Mélange", pointu: "Pointu" };
const LEVEL_HINT = {
  tubes: "Les grands tubes : tout le monde trouve.",
  melange: "Tubes et artistes moins connus, mélangés.",
  pointu: "Artistes d'un seul tube ou peu connus : pour les connaisseurs.",
};

const KEY = "blind.v1";
const byId = new Map(SONGS.map((s) => [s.id, s]));
const decadeOf = (y) => (y < 1960 ? 1950 : Math.floor(y / 10) * 10);

// ---------- État (persisté : un rechargement reprend la partie) ----------

const defaults = () => ({
  decades: [...DECADES],
  origin: "all",
  kind: "chanson",
  tag: null,
  level: "melange",
  themeId: "tout",
  source: "preview",
  spotifyStart: "milieu",
  // Pause entre deux chansons : secondes de décompte, ou 0 = aucune, -1 = lancement à la main.
  gap: 5,
  spotifyDevice: "",
  played: [],
  game: null,
});

let S = load();
let view = { screen: S.game ? "game" : "home", status: "idle", error: null, devices: null, track: null };
const audio = new Audio();
audio.preload = "auto";
// WAV vide : sert à « débloquer » l'élément audio dans un geste (iOS refuse ensuite play() hors geste sinon).
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
let unlocked = false;
function unlockAudio() {
  if (unlocked || S.source !== "preview") return;
  unlocked = true;
  if (!audio.src) audio.src = SILENT;
  audio.play().catch(() => {});
}

function load() {
  let s;
  try {
    s = { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    s = defaults();
  }
  // Réglages d'un thème connu : toujours ceux de la version actuelle (nouvelles décennies, nouveaux types).
  const t = THEMES.find((x) => x.id === s.themeId);
  if (t) Object.assign(s, { decades: [...t.decades], origin: t.origin, kind: t.kind, tag: t.tag ?? null });
  return s;
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const kindOk = (s) => S.kind === "tout" || (S.kind === "ecran" ? s.kind !== "chanson" : s.kind === "chanson");
const levelOk = (s) =>
  s.kind !== "chanson" || S.level === "melange" || (S.level === "tubes" ? s.level === 1 : s.level === 2);
// Thème transverse (Disney, compositeurs) : toutes les époques, y compris avant 1960.
const pool = () =>
  S.tag
    ? SONGS.filter((s) => s.tags?.includes(S.tag) && (S.origin === "all" || s.origin === S.origin))
    : SONGS.filter(
        (s) => kindOk(s) && levelOk(s) && S.decades.includes(decadeOf(s.year)) && (S.origin === "all" || s.origin === S.origin),
      );

/** Paquet alterné (artistes, langues, styles, époques) : les chansons pas encore entendues d'abord. */
const newDeck = () => buildDeck(pool(), S.played, byId);

const current = () => (S.game ? byId.get(S.game.deck[S.game.index]) : null);

// ---------- Rendu ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const root = document.getElementById("root");

// Un changement d'écran s'anime (fx.js) ; une simple mise à jour (pause, réglage) ne rejoue aucune entrée.
let shown = null;
let lastTap = null;
const screenOf = () => (view.screen !== "game" || !S.game ? "home" : view.status === "intermission" ? "gap" : S.game.revealed ? "reveal" : "play");

function render() {
  const screen = screenOf();
  const index = screen === "home" ? 0 : S.game.index;
  const changed = shown?.screen !== screen || shown?.index !== index;
  const kind = !shown || !changed ? null : screen === "home" ? "quit" : shown.screen === "home" ? "start" : screen === "reveal" ? "reveal" : "next";
  const focused = root.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  const first = !shown;
  shown = { screen, index };
  fx.swap(
    root,
    kind,
    () => {
      root.innerHTML = screen === "home" ? homeView() : gameView();
      root.classList.toggle("enter", changed);
    },
    lastTap,
  );
  fx.sync(root, { screen, status: view.status, gapEnd: view.gapEnd, gap: S.gap * 1000 });
  if (first && screen === "home") fx.intro();
  // Au clavier, le focus suit : même commande si elle existe encore, sinon l'action principale.
  if (focused?.action) {
    const same = [...root.querySelectorAll(`[data-action="${focused.action}"]`)].find((n) => Object.entries(focused).every(([k, v]) => n.dataset[k] === v));
    (same ?? root.querySelector(".btn-primary"))?.focus({ preventScroll: true });
  }
}

/** Texte découpé en lettres à animer une par une ; les lecteurs d'écran lisent le mot entier. */
const letters = (text) =>
  `<span class="visually-hidden">${esc(text)}</span><span class="letters" aria-hidden="true">${String(text)
    .split(" ")
    .map((w) => `<b>${[...w].map((c) => `<i>${esc(c)}</i>`).join("")}</b>`)
    .join(" ")}</span>`;

function homeView() {
  const n = pool().length;
  const clientId = music.spotifyClientId();
  const connected = music.spotifyConnected();
  return `
  <main class="screen home">
    <a class="btn btn-ghost btn-small back-link" href="/">← Ambianceur</a>
    <header class="brand">
      <div class="brand-lockup">
        <div class="hero-platter" data-platter></div>
        <h1 class="wordmark">${letters("Blind test")}<span class="wordmark-sub"><span>La musique joue.</span> <span>Qui trouve&nbsp;?</span></span></h1>
      </div>
    </header>

    ${view.error ? `<p class="banner banner-warn" role="alert">${esc(view.error)}</p>` : ""}

    <section class="block">
      <h2>Thème</h2>
      <div class="categories themes" role="radiogroup" aria-label="Thème">
        ${THEMES.map(
          (t) => `
          <button type="button" role="radio" aria-checked="${S.themeId === t.id}" class="category pack-cell theme-cell ${S.themeId === t.id ? "on" : ""}" data-action="theme" data-id="${t.id}">
            <span class="pack-copy"><span class="pack-title">${esc(t.title)}</span><span class="pack-sub">${esc(t.sub)}</span></span>
          </button>`,
        ).join("")}
      </div>
      <details class="more" ${S.themeId === "custom" ? "open" : ""}>
        <summary>Sur mesure (type, décennies, langue)</summary>
        <div class="stack">
          <div class="segmented" role="radiogroup" aria-label="Type">
            ${Object.entries(KINDS)
              .map(([k, label]) => `<button type="button" role="radio" aria-checked="${S.kind === k}" class="${S.kind === k ? "on" : ""}" data-action="kind" data-kind="${k}">${label}</button>`)
              .join("")}
          </div>
          <div class="categories decades">
            ${DECADES.map(
              (d) => `
              <label class="category ${S.decades.includes(d) ? "on" : ""}">
                <input type="checkbox" data-action="decade" data-decade="${d}" ${S.decades.includes(d) ? "checked" : ""} />${esc(DECADE_LABEL(d))}
              </label>`,
            ).join("")}
          </div>
          <div class="segmented" role="radiogroup" aria-label="Langue">
            ${Object.entries(ORIGINS)
              .map(([k, label]) => `<button type="button" role="radio" aria-checked="${S.origin === k}" class="${S.origin === k ? "on" : ""}" data-action="origin" data-origin="${k}">${label}</button>`)
              .join("")}
          </div>
          <p class="hint">« Français » = chanté en français (France, Belgique, Québec…) ; pour les films et séries, œuvre française.</p>
        </div>
      </details>
      ${S.tag || S.kind === "ecran" ? poolLine(n) : ""}
    </section>

    ${
      S.tag || S.kind === "ecran"
        ? ""
        : `<section class="block">
      <h2>Difficulté</h2>
      <div class="segmented" role="radiogroup" aria-label="Difficulté">
        ${Object.entries(LEVELS)
          .map(([k, label]) => `<button type="button" role="radio" aria-checked="${S.level === k}" class="${S.level === k ? "on" : ""}" data-action="level" data-level="${k}">${label}</button>`)
          .join("")}
      </div>
      <p class="hint">${LEVEL_HINT[S.level]}</p>
      ${poolLine(n)}
    </section>`
    }

    <section class="block">
      <h2>Son</h2>
      <div class="segmented" role="radiogroup" aria-label="Source">
        <button type="button" role="radio" aria-checked="${S.source === "preview"}" class="${S.source === "preview" ? "on" : ""}" data-action="source" data-source="preview">Extraits 30 s</button>
        <button type="button" role="radio" aria-checked="${S.source === "spotify"}" class="${S.source === "spotify" ? "on" : ""}" data-action="source" data-source="spotify">Spotify</button>
      </div>
      ${S.source === "preview" ? `<p class="hint">Extraits d'Apple Music joués par ce téléphone : rien à configurer. Branche-le sur une enceinte Bluetooth pour la soirée.</p>` : spotifyPanel(clientId, connected)}
      <p class="field-label">Pause entre deux chansons</p>
      <div class="segmented" role="radiogroup" aria-label="Pause entre deux chansons">
        ${GAPS.map(([v, label]) => `<button type="button" role="radio" aria-checked="${S.gap === v}" class="${S.gap === v ? "on" : ""}" data-action="gap" data-gap="${v}">${label}</button>`).join("")}
      </div>
    </section>

    <div class="actions-bottom dock">
      <button type="button" class="btn btn-primary btn-xl" data-action="start" ${n === 0 || (S.source === "spotify" && !connected) ? "disabled" : ""}>
        ${n === 0 ? "Rien à jouer" : S.source === "spotify" && !connected ? "Connecte Spotify" : "C'est parti"}
      </button>
    </div>
  </main>`;
}

function poolLine(n) {
  const played = new Set(S.played);
  const fresh = pool().filter((s) => !played.has(s.id)).length;
  const unit = S.kind === "chanson" ? (n > 1 ? "chansons" : "chanson") : n > 1 ? "morceaux" : "morceau";
  return `<p class="pool"><strong>${n}</strong> ${unit} au programme${
    fresh < n ? `, dont <strong>${fresh}</strong> jamais ${fresh > 1 ? "jouées" : "jouée"} ici` : ""
  }.</p>
  ${
    S.played.length
      ? `<p class="hint">Les titres déjà joués sur cet appareil (${S.played.length}) ne reviennent qu'une fois tous les autres passés.
         <button type="button" class="btn btn-ghost btn-small" data-action="forget">Effacer l'historique</button></p>`
      : ""
  }`;
}

function spotifyPanel(clientId, connected) {
  if (!clientId) {
    return `
      <p class="status warn">Spotify n'est pas encore configuré sur ce site.</p>
      <form class="stack" data-form="clientId">
        <label class="field"><span>Client ID de ton appli Spotify</span><input name="clientId" autocomplete="off" spellcheck="false" placeholder="32 caractères" /></label>
        <button type="submit" class="btn btn-secondary">Enregistrer</button>
      </form>
      <p class="hint">Sur developer.spotify.com : crée une appli (« Web API »), URI de redirection <strong>${esc(music.redirectUri())}</strong>, ajoute ton compte dans « User Management ». Compte Premium nécessaire.</p>`;
  }
  if (!connected) {
    return `
      <p class="hint">La musique joue sur un appareil Spotify (ce téléphone, un ordinateur, une enceinte connectée). Compte Premium nécessaire.</p>
      <button type="button" class="btn btn-secondary" data-action="spotify-login">Connecter Spotify</button>
      ${clientIdLink()}`;
  }
  const devices = view.devices;
  return `
    <p class="status ok">Spotify connecté</p>
    <div class="stack">
      <label class="field"><span>Jouer sur</span>
        <select data-action="device">
          <option value="">Appareil Spotify actif</option>
          ${(devices ?? [])
            .map((d) => `<option value="${esc(d.id)}" ${S.spotifyDevice === d.id ? "selected" : ""}>${esc(d.name)} (${esc(d.type)})${d.is_active ? " ●" : ""}</option>`)
            .join("")}
        </select>
      </label>
      <p class="hint">${devices === null ? "Recherche des appareils…" : devices.length === 0 ? "Aucun appareil : ouvre Spotify sur le téléphone ou l'enceinte qui doit jouer, puis actualise." : "Masque l'écran de l'appareil qui joue : il affiche le titre."}</p>
      <div class="segmented" role="radiogroup" aria-label="Départ du morceau">
        <button type="button" class="${S.spotifyStart === "debut" ? "on" : ""}" data-action="start-at" data-at="debut">Au début</button>
        <button type="button" class="${S.spotifyStart === "milieu" ? "on" : ""}" data-action="start-at" data-at="milieu">En plein morceau</button>
      </div>
      <div class="row">
        <button type="button" class="btn btn-secondary btn-small" data-action="devices">Actualiser</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="spotify-logout">Déconnecter</button>
      </div>
    </div>`;
}

const clientIdLink = () => `<button type="button" class="btn btn-ghost btn-small" data-action="clientid-reset">Changer de Client ID</button>`;

function gameView() {
  const g = S.game;
  const song = current();
  const total = g.deck.length;
  const n = g.index + 1;
  const playing = view.status === "playing";
  const loading = view.status === "loading";
  const top = `
    <header class="topbar">
      <button type="button" class="btn btn-ghost btn-small" data-action="quit">← Thèmes</button>
      <span class="round-left">${n}/${total}</span>
    </header>
    <div class="round-meta">
      <span class="round-number">N°${String(n).padStart(2, "0")}</span>
      <span class="badge badge-warmup">${esc(themeLabel())}</span>
    </div>`;

  if (view.status === "intermission") {
    const left = view.gapEnd ? Math.max(1, Math.ceil((view.gapEnd - Date.now()) / 1000)) : null;
    return `
    <main class="screen game intermission">
      ${left ? `<div class="charge" aria-hidden="true"></div>` : ""}
      <div class="corner-platter" data-platter></div>
      ${top}
      <section class="pause-card" aria-live="polite">
        <p class="now-label">${left ? "Prochaine chanson dans" : view.gapHeld ? "En attente" : "Prêts ?"}</p>
        <p class="year"><span class="overprint" id="gap-count">${left ?? "…"}</span></p>
        <p class="hint">${left ? "Le temps de souffler, compter les points ou remplir les verres." : "On lance quand tout le monde est prêt."}</p>
      </section>
      <div class="actions-bottom dock">
        <button type="button" class="btn btn-primary btn-xl" data-action="go">${left ? "Lancer maintenant" : "C'est reparti"}</button>
        ${left ? `<button type="button" class="btn btn-ghost btn-small" data-action="hold">Attendre</button>` : ""}
      </div>
    </main>`;
  }

  if (!g.revealed) {
    const label = loading ? "On cherche le disque…" : playing ? "Ça tourne…" : view.status === "error" ? "Pas de son" : "En pause";
    return `
    <main class="screen game ${playing ? "playing" : ""}">
      ${top}
      <section class="deck">
        <div class="deck-wire" data-wire></div>
        <div class="deck-platter" data-platter></div>
      </section>
      <section class="now" aria-live="polite">
        <p class="now-label">${label}</p>
        ${view.error ? `<p class="banner banner-warn" role="alert">${esc(view.error)}</p>` : ""}
      </section>
      <div class="controls">
        ${
          playing
            ? `<button type="button" class="btn btn-secondary" data-action="pause">❚❚ Pause</button>`
            : `<button type="button" class="btn btn-secondary" data-action="resume" ${loading ? "disabled" : ""}>▶ Lecture</button>`
        }
        <button type="button" class="btn btn-secondary" data-action="replay" ${loading ? "disabled" : ""}>↺ Rejouer</button>
      </div>
      <div class="actions-bottom dock">
        <button type="button" class="btn btn-primary btn-xl" data-action="reveal">Révéler</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="skip">Passer cette chanson</button>
      </div>
    </main>`;
  }

  const last = n >= total;
  const history = S.game.deck
    .slice(Math.max(0, g.index - 5), g.index)
    .reverse()
    .map((id) => byId.get(id))
    .filter(Boolean);
  return `
  <main class="screen game reveal ${playing ? "playing" : ""}">
    <div class="corner-platter" data-platter></div>
    ${top}
    <section class="reveal-card" aria-live="polite">
      <p class="year"><span class="overprint">${letters(song.year)}</span></p>
      ${
        song.work
          ? `<p class="badge badge-warmup">${song.kind === "serie" ? "Série" : "Film"}</p>
      <h1 class="reveal-title">${esc(song.work)}</h1>
      <p class="plate reveal-artist">${esc(song.title)}</p>
      <p class="reveal-by">${esc(song.artist)}</p>`
          : `<h1 class="reveal-title">${esc(song.title)}</h1>
      <p class="plate reveal-artist">${esc(song.artist)}</p>`
      }
    </section>
    <div class="controls">
      ${
        playing
          ? `<button type="button" class="btn btn-secondary" data-action="pause">❚❚ Pause</button>`
          : `<button type="button" class="btn btn-secondary" data-action="resume">▶ Lecture</button>`
      }
      <button type="button" class="btn btn-secondary" data-action="replay">↺ Rejouer</button>
    </div>
    ${
      history.length
        ? `<section class="block"><h2>Juste avant</h2><ol class="history">${history
            .map((s) => `<li><b>${s.year}</b><div>${esc(s.work ?? s.title)} <span>· ${esc(s.work ? s.title : s.artist)}</span></div></li>`)
            .join("")}</ol></section>`
        : ""
    }
    <div class="actions-bottom dock">
      ${
        last
          ? `<p class="hint">C'était la dernière chanson du thème.</p><button type="button" class="btn btn-primary btn-xl" data-action="quit">Fin : choisir un thème</button>`
          : `<button type="button" class="btn btn-primary btn-xl" data-action="next">Suivante</button>`
      }
    </div>
  </main>`;
}

function themeLabel() {
  const t = THEMES.find((x) => x.id === S.themeId);
  if (t) return t.tag || t.kind === "ecran" || S.level === "melange" ? t.title : `${t.title} · ${LEVELS[S.level]}`;
  const ds = DECADES.filter((d) => S.decades.includes(d));
  const parts = [S.kind === "chanson" ? null : KINDS[S.kind], S.level === "melange" ? null : LEVELS[S.level], ds.length === DECADES.length ? "Toutes époques" : ds.map(DECADE_LABEL).join(" · ")];
  if (S.origin !== "all") parts.push(ORIGINS[S.origin]);
  return parts.filter(Boolean).join(" · ");
}

let toastTimer = null;
function toast(text) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("p");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
}

// ---------- Lecture ----------

let playToken = 0;

function setStatus(status, error = null) {
  view.status = status;
  view.error = error;
  render();
}

/** Lance la chanson courante. Introuvable : on passe automatiquement à la suivante. */
async function playCurrent() {
  const song = current();
  if (!song) return;
  clearGap();
  cancelFade();
  const token = ++playToken;
  setStatus("loading");
  try {
    if (S.source === "spotify") {
      const track = await music.spotifyFindTrack(song);
      if (token !== playToken) return;
      if (!track) return skipUnavailable(song);
      view.track = track;
      await music.spotifyPlay(track, S.spotifyDevice, S.spotifyStart);
    } else {
      const found = await music.findPreview(song);
      if (token !== playToken) return;
      if (!found) return skipUnavailable(song);
      if (audio.src !== found.url) audio.src = found.url;
      audio.currentTime = 0;
      await audio.play();
    }
    if (token !== playToken) return;
    // Entendue = jouée, même si on quitte avant de révéler.
    markPlayed(song.id);
    save();
    setStatus("playing");
    prefetchNext();
  } catch (e) {
    if (token !== playToken) return;
    if (e?.name === "NotAllowedError") setStatus("paused", "Touche « Lecture » pour lancer le son.");
    else setStatus("error", e?.message || "Lecture impossible");
  }
}

function skipUnavailable(song) {
  toast(`Introuvable, on passe : chanson n°${S.game.index + 1}`);
  markPlayed(song.id);
  if (S.game.index + 1 >= S.game.deck.length) {
    S.game.revealed = true;
    save();
    return setStatus("idle", "Plus de chanson disponible pour ce thème.");
  }
  S.game.index += 1;
  save();
  return playCurrent();
}

function prefetchNext() {
  const next = S.game && byId.get(S.game.deck[S.game.index + 1]);
  if (!next) return;
  if (S.source === "spotify") music.spotifyFindTrack(next).catch(() => {});
  else music.findPreview(next).catch(() => {});
}

async function pause() {
  playToken++;
  try {
    if (S.source === "spotify") await music.spotifyPause();
    else audio.pause();
    setStatus("paused");
  } catch (e) {
    setStatus("error", e.message);
  }
}

async function resume() {
  if (S.source === "spotify") {
    if (!view.track) return playCurrent();
    try {
      await music.spotifyResume(S.spotifyDevice);
      setStatus("playing");
    } catch (e) {
      setStatus("error", e.message);
    }
    return;
  }
  unlockAudio();
  if (!audio.src || audio.src === SILENT) return playCurrent();
  try {
    await audio.play();
    setStatus("playing");
  } catch {
    playCurrent();
  }
}

audio.addEventListener("ended", () => {
  // L'événement peut venir du WAV de déblocage, arrivé après le changement de source : on vérifie l'état réel.
  if (view.screen === "game" && audio.ended && audio.src !== SILENT && view.status === "playing") setStatus("paused");
});

function markPlayed(id) {
  // Tout l'historique est gardé (quelques dizaines de Ko au plus) : rien ne revient avant que le thème soit épuisé.
  // Rejouée : elle passe en fin de liste, l'ordre reste celui des écoutes (deck.js espace ce qui vient de passer).
  if (S.played.at(-1) === id) return;
  S.played = [...S.played.filter((x) => x !== id), id];
}

// ---------- Pause entre deux chansons ----------

const GAPS = [[0, "Aucune"], [5, "5 s"], [10, "10 s"], [-1, "À la main"]];
let gapTimer = null;
let fadeId = null;

/** Arrête un fondu en cours et remet le volume : appelé avant chaque lancement. */
function cancelFade() {
  clearInterval(fadeId);
  fadeId = null;
  audio.volume = 1;
}

/** Baisse le son en ~0,6 s puis coupe (extraits) ; Spotify : pause directe. */
function fadeOut() {
  playToken++;
  if (S.source === "spotify") {
    if (view.status === "playing") music.spotifyPause().catch(() => {});
    return;
  }
  cancelFade();
  let i = 0;
  fadeId = setInterval(() => {
    i++;
    audio.volume = Math.max(0, 1 - i / 6);
    if (i >= 6) {
      clearInterval(fadeId);
      fadeId = null;
      audio.pause();
      audio.volume = 1;
    }
  }, 100);
}

function clearGap() {
  clearInterval(gapTimer);
  gapTimer = null;
  view.gapEnd = null;
  view.gapHeld = false;
}

/** Écran de pause avant la chanson courante : décompte (S.gap secondes) ou attente d'un geste (À la main). */
function intermission() {
  clearGap();
  if (!S.gap) return playCurrent();
  view.status = "intermission";
  view.error = null;
  if (S.gap > 0) {
    view.gapEnd = Date.now() + S.gap * 1000;
    gapTimer = setInterval(() => {
      if (view.status !== "intermission" || view.screen !== "game") return clearGap();
      if (Date.now() >= view.gapEnd) {
        clearGap();
        playCurrent();
      } else {
        const el = document.getElementById("gap-count");
        const left = Math.max(1, Math.ceil((view.gapEnd - Date.now()) / 1000));
        if (el && el.textContent !== String(left)) {
          el.textContent = String(left);
          fx.tick(el, left);
        }
      }
    }, 200);
  }
  render();
}

function stopSound() {
  clearGap();
  playToken++;
  audio.pause();
  if (S.source === "spotify" && view.status === "playing") music.spotifyPause().catch(() => {});
  view.status = "idle";
}

// ---------- Actions ----------

async function refreshDevices() {
  view.devices = null;
  render();
  try {
    view.devices = await music.spotifyDevices();
    if (S.spotifyDevice && !view.devices.some((d) => d.id === S.spotifyDevice)) S.spotifyDevice = "";
    save();
  } catch (e) {
    view.devices = [];
    view.error = e.message;
  }
  render();
}

const actions = {
  theme(el) {
    const t = THEMES.find((x) => x.id === el.dataset.id);
    Object.assign(S, { themeId: t.id, decades: [...t.decades], origin: t.origin, kind: t.kind, tag: t.tag ?? null });
    view.error = null;
    save();
    render();
  },
  decade(el) {
    const d = Number(el.dataset.decade);
    const next = el.checked ? [...new Set([...S.decades, d])] : S.decades.filter((x) => x !== d);
    if (next.length === 0) return render();
    S.decades = next.sort();
    S.themeId = "custom";
    S.tag = null;
    save();
    render();
    document.querySelector("details.more")?.setAttribute("open", "");
  },
  forget() {
    if (!window.confirm(`Effacer l'historique des ${S.played.length} titres déjà joués ?`)) return;
    S.played = [];
    save();
    render();
  },
  level(el) {
    S.level = el.dataset.level;
    save();
    render();
  },
  kind(el) {
    S.kind = el.dataset.kind;
    S.themeId = "custom";
    S.tag = null;
    save();
    render();
  },
  origin(el) {
    S.origin = el.dataset.origin;
    S.themeId = "custom";
    S.tag = null;
    save();
    render();
  },
  source(el) {
    S.source = el.dataset.source;
    view.error = null;
    save();
    render();
    if (S.source === "spotify" && music.spotifyConnected()) refreshDevices();
  },
  "start-at"(el) {
    S.spotifyStart = el.dataset.at;
    save();
    render();
  },
  device(el) {
    S.spotifyDevice = el.value;
    save();
  },
  devices: refreshDevices,
  async "spotify-login"() {
    try {
      await music.spotifyLogin();
    } catch (e) {
      view.error = e.message;
      render();
    }
  },
  "spotify-logout"() {
    music.spotifyLogout();
    render();
  },
  "clientid-reset"() {
    music.setSpotifyClientId("");
    music.spotifyLogout();
    const v = window.prompt("Client ID Spotify (vide = celui du site)", "");
    if (v) {
      music.setSpotifyClientId(v);
      music.spotifyLogout();
    }
    render();
  },
  start() {
    unlockAudio();
    S.game = { deck: newDeck(), index: 0, revealed: false, mixed: true };
    view.screen = "game";
    view.track = null;
    save();
    playCurrent();
  },
  reveal() {
    S.game.revealed = true;
    markPlayed(current().id);
    save();
    render();
    if ("vibrate" in navigator) navigator.vibrate?.(60);
  },
  next(el, immediate = false) {
    unlockAudio();
    S.game.index += 1;
    S.game.revealed = false;
    view.track = null;
    save();
    if (immediate || !S.gap) return playCurrent();
    fadeOut();
    intermission();
  },
  skip() {
    markPlayed(current().id);
    if (S.game.index + 1 >= S.game.deck.length) return actions.reveal();
    actions.next(null, true); // chanson ratée : pas de pause, on enchaîne
  },
  go() {
    unlockAudio();
    clearGap();
    playCurrent();
  },
  hold() {
    clearGap();
    view.gapHeld = true;
    render();
  },
  gap(el) {
    S.gap = Number(el.dataset.gap);
    save();
    render();
  },
  pause,
  resume,
  replay() {
    if (S.source === "spotify") {
      view.track = null;
      return playCurrent();
    }
    if (!audio.src || audio.src === SILENT) return playCurrent();
    audio.currentTime = 0;
    resume();
  },
  quit() {
    if (S.game && !S.game.revealed && !window.confirm("Arrêter la partie et revenir aux thèmes ?")) return;
    stopSound();
    S.game = null;
    view.screen = "home";
    save();
    render();
    if (S.source === "spotify" && music.spotifyConnected()) refreshDevices();
  },
};

root.addEventListener("pointerdown", (e) => {
  lastTap = { x: e.clientX, y: e.clientY };
  if (e.target.closest(".btn-primary:not(:disabled), .category, .segmented button")) fx.touch(e.clientX, e.clientY);
});
root.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "SELECT" || el.tagName === "INPUT") return;
  actions[el.dataset.action]?.(el);
});
root.addEventListener("change", (e) => {
  const el = e.target.closest("[data-action]");
  if (el && (el.tagName === "SELECT" || el.tagName === "INPUT")) actions[el.dataset.action]?.(el);
});
root.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-form=clientId]");
  if (!form) return;
  e.preventDefault();
  const v = new FormData(form).get("clientId")?.toString().trim();
  if (v && /^[A-Za-z0-9]{16,64}$/.test(v)) {
    music.setSpotifyClientId(v);
    view.error = null;
  } else view.error = "Client ID invalide (lettres et chiffres)";
  render();
});

// Garde l'écran allumé pendant la partie, si le navigateur le permet.
let wakeLock = null;
async function keepAwake() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible") wakeLock = await navigator.wakeLock.request("screen");
  } catch {
    wakeLock = null;
  }
}
document.addEventListener("visibilitychange", keepAwake);

// ---------- Démarrage ----------

(async () => {
  try {
    if (await music.spotifyHandleRedirect()) {
      S.source = "spotify";
      save();
      toast("Spotify connecté");
    }
  } catch (e) {
    view.error = e.message;
  }
  if (S.game) {
    // Partie commencée avant le tirage alterné : la suite est remise en ordre, la chanson en cours ne bouge pas.
    if (!S.game.mixed) {
      S.game.deck = reorderRest(S.game.deck, S.game.index, S.played, byId);
      S.game.mixed = true;
      save();
    }
    // Partie reprise après un rechargement : le son attend un geste (« Lecture »).
    view.status = "paused";
  }
  render();
  keepAwake();
  if (view.screen === "home" && S.source === "spotify" && music.spotifyConnected()) refreshDevices();
})();
