// Sources de musique : extraits Apple Music (sans compte) et Spotify (compte Premium, lecture sur un appareil Spotify).
// Le choix du bon enregistrement est fait par pickBest (pur, testé par scripts/check.mjs).

const STORE = "blind.spotify";

// ---------- Choix de l'enregistrement ----------

export const norm = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Titre sans les mentions entre parenthèses ou après un tiret (« - Remastered 2011 », « (feat. X) »). */
export const coreTitle = (s) =>
  norm(
    String(s)
      .replace(/\s[-–—]\s.*$/, "")
      .replace(/\s*[([].*?[)\]]/g, ""),
  );

const BAD = /\b(live|remix|mix|karaok\w*|instrumental|acoustic|acoustique|version|edit|cover|tribute|hommage|reprise|432 ?hz|8d|slowed|sped up|re ?recorded|demo|medley|arr|arranged|arrangement|instrumentale)\b/;

/** Noms sous lesquels les catalogues créditent aujourd'hui certains artistes. */
const ALIASES = { "maitre gims": ["gims"] };

/** Premier nom d'artiste : « Garou, Daniel Lavoie & Patrick Fiori » -> « garou ». */
const mainArtist = (s) => norm(String(s).split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bet\b|\band\b|\bx\b)\s*/i)[0]);

/**
 * candidates : [{ name, artists: string[], album, date }]. Renvoie le meilleur ou null.
 * Exige le bon titre et le bon artiste ; écarte live, remix, karaoké… sauf s'ils sont dans le titre attendu.
 */
export function pickBest(candidates, song) {
  const wantTitle = coreTitle(song.title);
  const wantArtist = mainArtist(song.artist);
  const wantArtists = [wantArtist, ...(ALIASES[wantArtist] ?? [])];
  const allowBad = BAD.test(norm(song.title));
  // Musique de film ou de série : l'œuvre (mot-clé) doit apparaître dans le titre ou l'album.
  const key = song.key ? norm(song.key) : null;
  const wantWords = wantTitle.split(" ");
  let best = null;
  for (const c of candidates) {
    const title = coreTitle(c.name);
    const full = norm(`${c.name} ${c.album ?? ""}`);
    const artists = norm(c.artists.join(" "));
    let score = 0;
    if (title === wantTitle) score += 10;
    else if (title.startsWith(wantTitle) || wantTitle.startsWith(title)) score += 5;
    else if (key && wantWords.every((w) => title.split(" ").includes(w))) score += 4;
    else continue;
    if (key) {
      // Mot entier : « Up » (Là-haut) ne doit pas valider « Superman ».
      if (!` ${norm(`${c.name} ${c.album ?? ""}`)} `.includes(` ${key} `)) continue;
      score += 2;
    }
    if (wantArtist && wantArtists.some((a) => artists.includes(a))) score += 8;
    else continue;
    // Artiste principal exact : écarte « Jacques Brel Is Alive and Well… » (troupe) au profit de Brel lui-même.
    if (c.artists.some((a) => wantArtists.includes(mainArtist(a)) || norm(a) === norm(song.artist))) score += 8;
    if (!allowBad && BAD.test(full)) score -= 10;
    // Une chanson sans sa voix (instrumental, karaoké) ne sert à rien : éliminatoire, sauf musique de film.
    if (!key && !allowBad && /\b(instrumental\w*|karaok\w*)\b/.test(full)) continue;
    if (/\b(best of|greatest hits|hits|compilation|anthologie|integrale|collection|annees|years|top)\b/.test(norm(c.album ?? ""))) score -= 2;
    const year = c.date ? Number(String(c.date).slice(0, 4)) : null;
    // La version la plus proche de l'année d'origine est en général l'originale.
    if (year) score -= Math.min(6, Math.abs(year - song.year) / 3);
    if (!best || score > best.score) best = { ...c, score };
  }
  return best && best.score > 6 ? best : null;
}

// ---------- Extraits Apple Music (API publique iTunes, CORS ouvert) ----------

const previewCache = new Map();

export async function findPreview(song) {
  if (previewCache.has(song.id)) return previewCache.get(song.id);
  const run = async (term, country = "FR") => {
    const url = `https://itunes.apple.com/search?media=music&entity=song&limit=25&country=${country}&term=${encodeURIComponent(term)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`itunes ${res.status}`);
    const data = await res.json();
    const candidates = (data.results ?? [])
      .filter((r) => r.previewUrl)
      .map((r) => ({ name: r.trackName, artists: [r.artistName], album: r.collectionName, date: r.releaseDate, url: r.previewUrl }));
    return pickBest(candidates, song);
  };
  // Catalogue français d'abord ; certains originaux n'y sont pas (seulement des reprises) : Belgique puis États-Unis.
  // Les extraits se lisent de partout.
  const term = song.key ? `${song.key} ${coreTitle(song.title)}` : `${mainArtist(song.artist)} ${coreTitle(song.title)}`;
  const second = song.key ? `${mainArtist(song.artist)} ${song.key}` : song.title;
  const promise = (async () =>
    (await run(term)) ?? (await run(second)) ?? (await run(term, "BE")) ?? (await run(term, "US")))();
  previewCache.set(song.id, promise);
  promise.catch(() => previewCache.delete(song.id));
  return promise;
}

// ---------- Spotify (OAuth PKCE, sans secret ; lecture par l'API « Connect ») ----------

const SCOPES = "user-read-playback-state user-modify-playback-state";
export const redirectUri = () => `${location.origin}/blind/`;

export function spotifyClientId() {
  return localStorage.getItem(`${STORE}.clientId`) || "";
}

export function setSpotifyClientId(id) {
  if (id) localStorage.setItem(`${STORE}.clientId`, id.trim());
  else localStorage.removeItem(`${STORE}.clientId`);
}

const loadTokens = () => {
  try {
    return JSON.parse(localStorage.getItem(`${STORE}.tokens`) || "null");
  } catch {
    return null;
  }
};
const saveTokens = (t) => localStorage.setItem(`${STORE}.tokens`, JSON.stringify(t));

export const spotifyConnected = () => !!loadTokens()?.refresh;

export function spotifyLogout() {
  localStorage.removeItem(`${STORE}.tokens`);
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function spotifyLogin() {
  const clientId = spotifyClientId();
  if (!clientId) throw new Error("Client ID Spotify manquant");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  sessionStorage.setItem(`${STORE}.pkce`, JSON.stringify({ verifier, state }));
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SCOPES,
    state,
  });
  location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

/** Retour de la page de connexion Spotify (?code=…&state=…). Renvoie true si un retour a été traité. */
export async function spotifyHandleRedirect() {
  const params = new URLSearchParams(location.search);
  if (!params.has("code") && !params.has("error")) return false;
  history.replaceState(null, "", "/blind/");
  const pkce = JSON.parse(sessionStorage.getItem(`${STORE}.pkce`) || "null");
  sessionStorage.removeItem(`${STORE}.pkce`);
  if (params.has("error")) throw new Error(`Connexion Spotify refusée (${params.get("error")})`);
  if (!pkce || pkce.state !== params.get("state")) throw new Error("Connexion Spotify expirée, recommence");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: params.get("code"),
      redirect_uri: redirectUri(),
      client_id: spotifyClientId(),
      code_verifier: pkce.verifier,
    }),
  });
  if (!res.ok) throw new Error(`Connexion Spotify impossible (${res.status})`);
  const t = await res.json();
  saveTokens({ access: t.access_token, refresh: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000 });
  return true;
}

async function accessToken() {
  const t = loadTokens();
  if (!t?.refresh) throw new SpotifyError("auth", "Spotify n'est pas connecté");
  if (t.access && Date.now() < t.expiresAt - 60_000) return t.access;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: spotifyClientId() }),
  });
  if (!res.ok) {
    spotifyLogout();
    throw new SpotifyError("auth", "Session Spotify expirée : reconnecte-toi");
  }
  const n = await res.json();
  saveTokens({ access: n.access_token, refresh: n.refresh_token || t.refresh, expiresAt: Date.now() + n.expires_in * 1000 });
  return n.access_token;
}

export class SpotifyError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204 || res.status === 202) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const reason = data?.error?.reason || data?.error?.message || res.status;
    if (res.status === 404 || reason === "NO_ACTIVE_DEVICE") {
      throw new SpotifyError("device", "Aucun appareil Spotify actif : ouvre Spotify sur l'appareil qui doit jouer, puis « Actualiser »");
    }
    if (res.status === 403) throw new SpotifyError("premium", "Spotify refuse la lecture (compte Premium nécessaire, ou compte non autorisé dans l'appli Spotify)");
    if (res.status === 401) {
      spotifyLogout();
      throw new SpotifyError("auth", "Session Spotify expirée : reconnecte-toi");
    }
    throw new SpotifyError("api", `Spotify : ${reason}`);
  }
  return data;
}

export async function spotifyDevices() {
  const data = await api("/me/player/devices");
  return (data?.devices ?? []).filter((d) => !d.is_restricted);
}

const trackCache = new Map();

export async function spotifyFindTrack(song) {
  if (trackCache.has(song.id)) return trackCache.get(song.id);
  const search = async (q) => {
    const data = await api(`/search?type=track&limit=10&market=from_token&q=${encodeURIComponent(q)}`);
    const candidates = (data?.tracks?.items ?? []).map((t) => ({
      name: t.name,
      artists: t.artists.map((a) => a.name),
      album: t.album?.name,
      date: t.album?.release_date,
      uri: t.uri,
      durationMs: t.duration_ms,
    }));
    return pickBest(candidates, song);
  };
  const title = coreTitle(song.title);
  const artist = mainArtist(song.artist);
  const found = song.key
    ? (await search(`${title} ${song.key}`)) ?? (await search(`${artist} ${song.key}`))
    : (await search(`track:${title} artist:${artist}`)) ?? (await search(`${title} ${artist}`));
  trackCache.set(song.id, found);
  return found;
}

/** Lance le morceau sur l'appareil choisi. start : « debut » ou « milieu » (≈ 30 % du morceau). */
export async function spotifyPlay(track, deviceId, start) {
  const position = start === "milieu" ? Math.round(Math.min(75_000, Math.max(20_000, track.durationMs * 0.3))) : 0;
  const q = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : "";
  await api(`/me/player/play${q}`, { method: "PUT", body: { uris: [track.uri], position_ms: position } });
}

export async function spotifyPause() {
  await api("/me/player/pause", { method: "PUT" });
}

export async function spotifyResume(deviceId) {
  const q = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : "";
  await api(`/me/player/play${q}`, { method: "PUT" });
}
