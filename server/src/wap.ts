import {
  PACK_LABELS,
  ROLE_LABELS,
  ROOM_CODE_PATTERN,
  type ClientMessage,
  type ErrorCode,
  type Pack,
  type PublicState,
} from "@ambianceur/shared";

export interface WapRoomBridge {
  claim(): Promise<boolean>;
  exists(): Promise<boolean>;
  wapState(profile: { deviceId: string; pseudo: string; avatar: string }): Promise<
    { ok: true; state: PublicState } | { ok: false; error: ErrorCode }
  >;
  wapMessage(
    profile: { deviceId: string; pseudo: string; avatar: string },
    message: ClientMessage,
  ): Promise<{ ok: true; state: PublicState } | { ok: false; error: ErrorCode }>;
}

export interface WapHandlerDeps {
  randomCode: () => string;
  getRoom: (code: string) => Promise<WapRoomBridge>;
  onRoomCreated: () => Promise<void>;
}

const DEFAULT_AVATAR = "📟";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function wantsWml(request: Request, url: URL): boolean {
  const fmt = url.searchParams.get("fmt");
  if (fmt === "wml") return true;
  if (fmt === "html") return false;
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("text/vnd.wap.wml") && !accept.includes("text/html");
}

function cleanPseudo(raw: string | null): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 20);
}

function cleanDeviceId(raw: string | null): string {
  const clean = (raw ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  return clean.length >= 6 ? clean : `wap-${crypto.randomUUID().slice(0, 12)}`;
}

function roomUrl(
  code: string,
  params: { d: string; p: string; fmt?: "wml" | "html"; err?: string; act?: string; t?: string; y?: string; k?: string },
): string {
  const q = new URLSearchParams();
  q.set("d", params.d);
  q.set("p", params.p);
  if (params.fmt) q.set("fmt", params.fmt);
  if (params.err) q.set("err", params.err);
  if (params.act) q.set("act", params.act);
  if (params.t) q.set("t", params.t);
  if (params.y) q.set("y", params.y);
  if (params.k) q.set("k", params.k);
  return `/wap/r/${code}?${q.toString()}`;
}

function renderDoc(opts: {
  wml: boolean;
  title: string;
  refreshSec?: number;
  refreshUrl?: string;
  bodyHtml: string;
  bodyWml: string;
}): Response {
  if (opts.wml) {
    const timer =
      opts.refreshSec && opts.refreshUrl
        ? `<onevent type="ontimer"><go href="${esc(opts.refreshUrl)}"/></onevent><timer value="${opts.refreshSec * 10}"/>`
        : "";
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE wml PUBLIC "-//WAPFORUM//DTD WML 1.3//EN" "http://www.wapforum.org/DTD/wml13.dtd">
<wml><card id="main" title="${esc(opts.title)}">${timer}${opts.bodyWml}</card></wml>`;
    return new Response(xml, {
      headers: {
        "Content-Type": "text/vnd.wap.wml; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const refresh =
    opts.refreshSec && opts.refreshUrl
      ? `<meta http-equiv="refresh" content="${opts.refreshSec};url=${esc(opts.refreshUrl)}" />`
      : "";

  const html = `<!DOCTYPE html PUBLIC "-//WAPFORUM//DTD XHTML Mobile 1.0//EN" "http://www.wapforum.org/DTD/xhtml-mobile10.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="fr">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
${refresh}
<title>${esc(opts.title)}</title>
<style>
body{background:#c5d3a8;color:#182412;font-family:monospace;font-size:14px;margin:0;padding:10px;max-width:340px}
h1,h2,p{margin:0 0 8px}
h1{font-size:16px;border-bottom:2px solid #182412;padding-bottom:4px}
.box{border:1px solid #182412;padding:8px;margin-bottom:8px;background:#d3dfba}
.btn,a.btn{display:block;border:2px solid #182412;background:#182412;color:#c5d3a8;text-decoration:none;text-align:center;padding:6px;margin:5px 0;font-weight:bold;font-family:monospace;width:100%;box-sizing:border-box}
a.link{display:block;border:1px solid #182412;color:#182412;text-decoration:none;padding:6px;margin:4px 0;background:#dbe5c5}
input{width:100%;box-sizing:border-box;border:1px solid #182412;background:#edf2df;color:#182412;padding:5px;margin:4px 0;font-family:monospace;font-size:14px}
.dim{font-size:12px;opacity:.85}
</style>
</head>
<body>
${opts.bodyHtml}
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function renderHome(wml: boolean, d: string, p: string, err: string | null): Response {
  const fmt: "wml" | "html" = wml ? "wml" : "html";
  const otherFmt = wml ? "html" : "wml";
  const otherLabel = wml ? "Version WAP 2.0 (HTML)" : "Pur WML 1.3 (?fmt=wml)";
  const errHtml = err ? `<p class="box"><strong>! ${esc(err)}</strong></p>` : "";
  const errWml = err ? `<p><b>! ${esc(err)}</b></p>` : "";

  const bodyHtml = `<h1>AMBIANCEUR WAP</h1>
<p class="dim">Edition retro sans JS · 0 cookie · memes parties</p>
${errHtml}
<form action="/wap/join" method="get" class="box">
<input type="hidden" name="d" value="${esc(d)}" />
<input type="hidden" name="fmt" value="${fmt}" />
<p><label>Ton pseudo :<br /><input type="text" name="p" value="${esc(p)}" maxlength="20" /></label></p>
<p><label>Code salle (4 lettres) :<br /><input type="text" name="c" maxlength="4" /></label></p>
<button type="submit" class="btn">Rejoindre la partie</button>
<button type="submit" name="create" value="1" class="btn">Creer une nouvelle salle</button>
</form>
<p class="dim"><a href="/wap?fmt=${otherFmt}&amp;d=${esc(d)}&amp;p=${esc(p)}">${otherLabel}</a> · <a href="/">Version smartphone</a></p>`;

  const bodyWml = `<p><b>AMBIANCEUR WAP</b><br/>Sans JS · memes salles</p>
${errWml}
<p>Pseudo: <input name="p" value="${esc(p)}" maxlength="20"/></p>
<p>Code (4 lettres): <input name="c" format="AAAA" maxlength="4"/></p>
<p><anchor>Rejoindre<go href="/wap/join" method="get">
<postfield name="d" value="${esc(d)}"/>
<postfield name="p" value="$(p)"/>
<postfield name="c" value="$(c)"/>
<postfield name="fmt" value="wml"/>
</go></anchor></p>
<p><anchor>Creer salle<go href="/wap/join" method="get">
<postfield name="d" value="${esc(d)}"/>
<postfield name="p" value="$(p)"/>
<postfield name="create" value="1"/>
<postfield name="fmt" value="wml"/>
</go></anchor></p>
<p><a href="/wap?fmt=${otherFmt}">${otherLabel}</a></p>`;

  return renderDoc({ wml, title: "Ambianceur WAP", bodyHtml, bodyWml });
}

function renderGame(
  wml: boolean,
  state: PublicState,
  d: string,
  p: string,
  err: string | null,
): Response {
  const fmt: "wml" | "html" = wml ? "wml" : "html";
  const selfUrl = roomUrl(state.code, { d, p, fmt });
  const link = (act: string, extra?: { t?: string; y?: string; k?: string }) =>
    roomUrl(state.code, { d, p, fmt, act, ...extra });

  const errHtml = err ? `<p class="box"><b>! ${esc(err)}</b></p>` : "";
  const errWml = err ? `<p><b>! ${esc(err)}</b></p>` : "";

  let bodyHtml = `<h1>SALLE ${esc(state.code)} · ${state.players.length}J</h1>${errHtml}`;
  let bodyWml = `<p><b>SALLE ${esc(state.code)} (${state.players.length}J)</b></p>${errWml}`;
  let refreshSec: number | undefined = 4;

  if (state.phase === "lobby") {
    const names = state.players.map((pl) => `${pl.pseudo}${pl.isHost ? "*" : ""}`).join(", ");
    const activePacks = Object.entries(state.packs ?? {})
      .filter(([, on]) => on)
      .map(([pk]) => PACK_LABELS[pk as Pack]?.title ?? pk);
    const packs = activePacks.slice(0, 3).join(", ");
    const canStartHtml =
      state.you.isHost && state.canStart
        ? `<a class="btn" href="${esc(link("start"))}">Lancer la partie</a>`
        : state.you.isHost
          ? `<p class="dim">Il faut au moins 3 joueurs pour lancer.</p>`
          : `<p class="dim">En attente de l'hote...</p>`;
    const canStartWml =
      state.you.isHost && state.canStart
        ? `<p><a href="${esc(link("start"))}">Lancer la partie</a></p>`
        : `<p>${state.you.isHost ? "Min 3 joueurs requis." : "Attente de l'hote..."}</p>`;

    bodyHtml += `<div class="box"><p><b>Joueurs :</b> ${esc(names)}</p>
<p class="dim">Packs : ${esc(packs)}${activePacks.length > 3 ? "…" : ""}</p></div>
${canStartHtml}`;
    bodyWml += `<p>Joueurs: ${esc(names)}</p>${canStartWml}`;
  } else if (state.phase === "question" && state.round) {
    const r = state.round;
    const sec = Math.max(0, Math.ceil((r.deadline - state.serverNow) / 1000));
    const answered = state.you.answer !== null;
    refreshSec = answered ? 3 : 8;

    bodyHtml += `<div class="box"><p class="dim">Manche ${r.number} · ${sec}s</p><p><b>${esc(r.text)}</b></p></div>`;
    bodyWml += `<p>M${r.number} (${sec}s): <b>${esc(r.text)}</b></p>`;

    if (state.you.spectator) {
      bodyHtml += `<p class="box">Spectateur sur cette manche...</p>`;
      bodyWml += `<p>Spectateur sur cette manche...</p>`;
    } else if (answered) {
      bodyHtml += `<p class="box">Reponse enregistree (${r.answeredCount}/${r.participantCount}).</p>`;
      bodyWml += `<p>Reponse envoyee (${r.answeredCount}/${r.participantCount}).</p>`;
    } else if (r.type === "yesno") {
      bodyHtml += `<a class="btn" href="${esc(link("yesno", { y: "1" }))}">OUI</a>
<a class="btn" href="${esc(link("yesno", { y: "0" }))}">NON</a>`;
      bodyWml += `<p><a href="${esc(link("yesno", { y: "1" }))}">OUI</a> | <a href="${esc(link("yesno", { y: "0" }))}">NON</a></p>`;
    } else {
      const participants = state.players.filter((pl) => r.participantIds.includes(pl.id));
      const choicesHtml = participants
        .map((pt) => `<a class="link" href="${esc(link("vote", { t: pt.id }))}">&gt; ${esc(pt.pseudo)}</a>`)
        .join("");
      const choicesWml = participants
        .map((pt) => `<br/><a href="${esc(link("vote", { t: pt.id }))}">${esc(pt.pseudo)}</a>`)
        .join("");
      bodyHtml += choicesHtml;
      bodyWml += `<p>Vote:${choicesWml}</p>`;
    }

    if (state.you.isHost) {
      bodyHtml += `<p class="dim"><a href="${esc(link("reveal"))}">Reveler</a> · <a href="${esc(link("skip"))}">Passer</a></p>`;
      bodyWml += `<p><a href="${esc(link("reveal"))}">Reveler</a> · <a href="${esc(link("skip"))}">Passer</a></p>`;
    }
  } else if (state.phase === "reveal" && state.reveal) {
    const rev = state.reveal;
    const cat = rev.result.kind === "vote"
      ? rev.result.ranking.slice(0, 5).map((item, i) => `${i + 1}. ${item.pseudo} (${item.votes})`).join("<br />")
      : rev.result.kind === "yesno"
        ? `OUI : ${rev.result.yes} / ${rev.result.total}`
        : `Pas assez de reponses (${rev.result.total})`;

    bodyHtml += `<div class="box"><p><b>${esc(rev.text)}</b></p><p>${cat}</p>${
      state.paused ? `<p><b>[PAUSE : 2s faut qu'on en parle]</b></p>` : ""
    }</div>`;
    bodyWml += `<p><b>${esc(rev.text)}</b><br/>${cat.replaceAll("<br />", "<br/>")}</p>`;

    const holdCount = state.holdCount ?? 0;
    const holdTarget = state.holdTarget ?? 2;
    if (!state.paused) {
      bodyHtml += `<a class="link" href="${esc(link("hold"))}">2s, faut qu'on en parle (${holdCount}/${holdTarget})</a>`;
      bodyWml += `<p><a href="${esc(link("hold"))}">2s pause (${holdCount}/${holdTarget})</a></p>`;
    } else if (state.you.isHost) {
      bodyHtml += `<a class="btn" href="${esc(link("resume"))}">Reprendre / Suivante</a>`;
      bodyWml += `<p><a href="${esc(link("resume"))}">Reprendre</a></p>`;
    }
    if (state.you.isHost) {
      bodyHtml += `<p class="dim"><a href="${esc(link("skip"))}">Question suivante</a> · <a href="${esc(link("stop"))}">Terminer</a></p>`;
    }
  } else if ((state.blind || state.undercover || state.wave || state.bluff)) {
    refreshSec = 4;
    const { text, links } = playView(state);
    bodyHtml += `<div class="box">${text.map((t) => `<p>${esc(t)}</p>`).join("")}</div>`;
    bodyHtml += links.map((l) => `<a class="link" href="${esc(link(l.act, l))}">&gt; ${esc(l.label)}</a>`).join("");
    bodyWml += text.map((t) => `<p>${esc(t)}</p>`).join("");
    bodyWml += links.map((l) => `<p><a href="${esc(link(l.act, l))}">${esc(l.label)}</a></p>`).join("");
    const guessing = state.undercover?.step === "guess" && state.undercover.lastVote?.outId === state.you.id;
    const lying = state.bluff?.step === "write" && state.bluff.yourLie === null;
    if (state.phase === "play" && (guessing || lying)) {
      const [act, label, button, max] = lying ? ["lie", "Ta fausse reponse", "Envoyer", 50] : ["guess", "Le mot des civils", "Je tente", 40];
      // Pas de rafraichissement pendant la saisie du mot.
      refreshSec = undefined;
      bodyHtml += `<form action="/wap/r/${esc(state.code)}" method="get" class="box">
<input type="hidden" name="d" value="${esc(d)}" /><input type="hidden" name="p" value="${esc(p)}" />
<input type="hidden" name="fmt" value="${fmt}" /><input type="hidden" name="act" value="${act}" />
<p><label>${label} :<br /><input type="text" name="t" maxlength="${max}" /></label></p>
<button type="submit" class="btn">${button}</button></form>`;
      bodyWml += `<p><input name="g" maxlength="${max}"/><anchor>${button}<go href="/wap/r/${esc(state.code)}" method="get">
<postfield name="d" value="${esc(d)}"/><postfield name="p" value="${esc(p)}"/><postfield name="fmt" value="wml"/>
<postfield name="act" value="${act}"/><postfield name="t" value="$(g)"/></go></anchor></p>`;
    }
  } else {
    bodyHtml += `<p class="box"><b>Partie terminee !</b> Retour au salon dans quelques secondes.</p>`;
    bodyWml += `<p>Partie terminee !</p>`;
  }

  const otherFmt = wml ? "html" : "wml";
  bodyHtml += `<p class="dim"><a href="${esc(selfUrl)}">Actualiser</a> · <a href="${esc(
    roomUrl(state.code, { d, p, fmt: otherFmt }),
  )}">${wml ? "HTML" : "WML"}</a> · <a href="/wap?d=${esc(d)}&amp;p=${esc(p)}">Quitter</a></p>`;
  bodyWml += `<p><a href="${esc(selfUrl)}">Actualiser</a> · <a href="/wap?fmt=wml&amp;d=${esc(d)}&amp;p=${esc(p)}">Accueil</a></p>`;

  const title = `${state.code} · Ambianceur`;
  return renderDoc({ wml, title, refreshSec, refreshUrl: selfUrl, bodyHtml, bodyWml });
}

/** Blind test et Undercover en version texte : quelques lignes et des liens d'action. */
function playView(state: PublicState): { text: string[]; links: { act: string; label: string; t?: string; k?: string }[] } {
  const text: string[] = [];
  const links: { act: string; label: string; t?: string; k?: string }[] = [];
  const name = (id: string | null) => state.players.find((pl) => pl.id === id)?.pseudo ?? "?";
  const over = state.phase === "end";
  const b = state.blind;
  const u = state.undercover;
  const w = state.wave;
  const f = state.bluff;
  if (b) {
    const k = String(b.token);
    text.push(`Blind test ${b.round}/${b.total}`);
    if (b.answer && (b.step === "reveal" || over)) text.push(`C'etait : ${b.answer.work ?? b.answer.title} (${b.answer.artist}, ${b.answer.year})`);
    else if (b.step === "buzzed") text.push(`${name(b.buzzerId)} repond !`);
    else if (b.step === "loading") text.push("Le morceau arrive...");
    else if (b.yourChoice !== null) text.push("Reponse envoyee.");
    else if (b.mode === "choix") b.options.forEach((o, i) => links.push({ act: "choice", label: o.sub ? `${o.label} - ${o.sub}` : o.label, t: String(i), k }));
    else if (!state.you.isHost && !b.lockedIds.includes(state.you.id)) links.push({ act: "buzz", label: "BUZZ", k });
    if (b.step === "reveal" || over) text.push(b.scores.slice(0, 5).map((x) => `${x.pseudo} ${x.points}`).join(", "));
  } else if (u) {
    if (u.you.playing && !over) text.push(u.you.isWhite ? "Tu es Mister White : pas de mot, bluffe !" : `Ton mot : ${u.you.word}`);
    if (u.result) {
      text.push(u.result.winner === "civils" ? "Les civils gagnent !" : u.result.winner === "white" ? "Mister White gagne !" : "Les intrus gagnent !");
      text.push(`Civils : ${u.result.civilWord}. Undercover : ${u.result.undercoverWord}.`);
      text.push(u.seats.map((x) => `${x.pseudo} (${x.role ? ROLE_LABELS[x.role] : "?"})`).join(", "));
    } else if (u.step === "clues") {
      text.push(u.speakerId === state.you.id ? "A toi : donne un indice a voix haute." : `C'est a ${name(u.speakerId)} de parler.`);
      if (u.speakerId === state.you.id) links.push({ act: "clue", label: "Indice donne" });
    } else if (u.step === "vote") {
      text.push(u.you.vote ? "Vote enregistre." : "Qui est l'intrus ?");
      if (u.you.playing && !u.you.out && !u.you.vote) {
        for (const id of u.candidateIds) if (id !== state.you.id) links.push({ act: "accuse", label: name(id), t: id });
      }
    } else {
      const out = u.seats.find((x) => x.id === u.lastVote?.outId);
      text.push(out ? `${out.pseudo} est elimine (${out.role ? ROLE_LABELS[out.role] : "?"}).` : "Personne n'est elimine.");
    }
  }
  if (w) {
    text.push(`Longueur d'onde ${w.round}/${w.total}`, `0 = ${w.left}, 100 = ${w.right}`);
    if (w.clue) text.push(`Indice : ${w.clue}`);
    const guiding = w.guideId === state.you.id;
    if (w.step === "clue") {
      text.push(guiding ? `Cible : ${w.target}. Donne un indice a voix haute.` : `${name(w.guideId)} cherche un indice.`);
      if (guiding) links.push({ act: "clue", label: "Indice donne" });
    } else if (w.step === "guess" && !guiding) {
      if (w.yourValue !== null) text.push(`Ta reponse : ${w.yourValue}`);
      for (const v of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) links.push({ act: "place", label: String(v), t: String(v) });
    } else if (w.step === "reveal" || over) {
      text.push(`Cible : ${w.target}`, w.scores.slice(0, 5).map((x) => `${x.pseudo} ${x.points}`).join(", "));
    }
  }
  if (f) {
    text.push(`Bluff ${f.round}/${f.total}`, f.question);
    if (f.step === "write" && !over) text.push(f.yourLie ? `Ton mensonge : ${f.yourLie}` : "Invente une reponse credible.");
    else if (f.step === "vote" && !over) {
      text.push(f.yourPick === null ? "Laquelle est vraie ?" : `Ton choix : ${f.options[f.yourPick]}`);
      f.options.forEach((o, i) => i !== f.yourOption && links.push({ act: "pick", label: o, t: String(i) }));
    } else {
      text.push(`Vraie reponse : ${f.results.find((r) => r.truth)?.text ?? "?"}`);
      text.push(f.scores.slice(0, 5).map((x) => `${x.pseudo} ${x.points}`).join(", "));
    }
  }
  if (over && state.you.isHost) links.push({ act: "start", label: "Rejouer" }, { act: "stop", label: "Retour au salon" });
  else if (over) text.push("L'hote peut relancer.");
  else if (state.you.isHost) links.push({ act: "skip", label: "Passer" });
  return { text, links };
}

function actionFromQuery(url: URL): ClientMessage | null {
  const act = url.searchParams.get("act");
  if (act === "start") return { type: "start" };
  if (act === "reveal") return { type: "forceReveal" };
  if (act === "skip") return { type: "skip" };
  if (act === "hold") return { type: "hold" };
  if (act === "resume") return { type: "resume" };
  if (act === "stop") return { type: "stop" };
  const target = url.searchParams.get("t") ?? "";
  const token = Number(url.searchParams.get("k"));
  if (act === "choice" && /^[0-3]$/.test(target) && token > 0) return { type: "blindAnswer", token, choice: Number(target) };
  if (act === "buzz" && token > 0) return { type: "buzz", token };
  if (act === "place" && /^\d{1,3}$/.test(target) && Number(target) <= 100) return { type: "place", value: Number(target) };
  if (act === "pick" && /^\d{1,2}$/.test(target) && Number(target) <= 20) return { type: "pick", choice: Number(target) };
  if (act === "lie") return { type: "lie", text: target.slice(0, 200) };
  if (act === "clue") return { type: "clue", text: "" };
  if (act === "accuse" && target) return { type: "accuse", playerId: target };
  if (act === "guess") return { type: "guess", text: target.slice(0, 200) };
  if (act === "yesno") {
    const y = url.searchParams.get("y");
    if (y === "1" || y === "0") return { type: "answer", answer: { kind: "yesno", yes: y === "1" } };
  }
  if (act === "vote") {
    if (target) return { type: "answer", answer: { kind: "vote", playerId: target } };
  }
  return null;
}

const ERROR_TEXT: Record<ErrorCode, string> = {
  not_found: "Salle introuvable ou fermee.",
  full: "Salle complete (30 joueurs max).",
  kicked: "Tu as ete exclu.",
  invalid_profile: "Pseudo invalide (1 a 20 caracteres).",
  invalid_message: "Action invalide.",
  forbidden: "Reserve a l'hote.",
  not_enough_players: "Pas assez de joueurs.",
  no_questions: "Plus de questions.",
  too_many_questions: "Trop de questions en attente.",
  invalid_question: "Question invalide.",
  invalid_clue: "Interdit de donner ton mot.",
  too_true: "C'est la vraie reponse ! Invente autre chose.",
  wrong_phase: "Action impossible maintenant.",
};

export async function handleWapRequest(request: Request, url: URL, deps: WapHandlerDeps): Promise<Response> {
  const wml = wantsWml(request, url);
  const fmt: "wml" | "html" = wml ? "wml" : "html";
  const d = cleanDeviceId(url.searchParams.get("d"));
  const p = cleanPseudo(url.searchParams.get("p"));
  const err = url.searchParams.get("err");

  if (url.pathname === "/wap" || url.pathname === "/wap/") {
    return renderHome(wml, d, p, err);
  }

  if (url.pathname === "/wap/join") {
    const create = url.searchParams.get("create") === "1";
    const pseudo = cleanPseudo(url.searchParams.get("p"));
    if (!pseudo) {
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&err=${encodeURIComponent("Entre un pseudo d'abord.")}`, url), 302);
    }
    if (create) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const code = deps.randomCode();
        const stub = await deps.getRoom(code);
        if (await stub.claim()) {
          await deps.onRoomCreated();
          return Response.redirect(new URL(roomUrl(code, { d, p: pseudo, fmt }), url), 302);
        }
      }
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&p=${encodeURIComponent(pseudo)}&err=${encodeURIComponent("Erreur creation.")}`, url), 302);
    }

    const code = (url.searchParams.get("c") ?? "").trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) {
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&p=${encodeURIComponent(pseudo)}&err=${encodeURIComponent("Code a 4 lettres invalide.")}`, url), 302);
    }
    const stub = await deps.getRoom(code);
    if (!(await stub.exists())) {
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&p=${encodeURIComponent(pseudo)}&err=${encodeURIComponent("Partie introuvable.")}`, url), 302);
    }
    return Response.redirect(new URL(roomUrl(code, { d, p: pseudo, fmt }), url), 302);
  }

  const roomMatch = url.pathname.match(/^\/wap\/r\/([^/]+)\/?$/);
  if (roomMatch) {
    const code = roomMatch[1]!.toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code) || !p) {
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&err=${encodeURIComponent("Pseudo ou code requis.")}`, url), 302);
    }
    const stub = await deps.getRoom(code);
    const profile = { deviceId: d, pseudo: p, avatar: DEFAULT_AVATAR };
    const message = actionFromQuery(url);
    if (message) {
      const res = await stub.wapMessage(profile, message);
      const nextErr = res.ok ? undefined : ERROR_TEXT[res.error];
      return Response.redirect(new URL(roomUrl(code, { d, p, fmt, err: nextErr }), url), 303);
    }
    const res = await stub.wapState(profile);
    if (!res.ok) {
      return Response.redirect(new URL(`/wap?fmt=${fmt}&d=${encodeURIComponent(d)}&p=${encodeURIComponent(p)}&err=${encodeURIComponent(ERROR_TEXT[res.error])}`, url), 302);
    }
    return renderGame(wml, res.state, d, p, err);
  }

  return new Response("Not found", { status: 404 });
}
