// Animations : « le courant passe ». Le disque est la source d'énergie du jeu : un seul et même objet, déplacé d'un écran à
// l'autre. Bras posé + fil qui vibre = la musique joue ; fil plat = silence. Chaque changement d'écran part du disque.
// Aucune dépendance. Styles posés par script seulement (la CSP refuse les attributs style). Rien ne tourne pour rien : les
// boucles s'arrêtent dès qu'il n'y a plus rien à dessiner, que l'onglet est caché ou que le disque sort de l'écran.
// « Réduire les animations » : fondu entre écrans, disque immobile, fil figé ; l'état reste lisible.

const YELLOW = "#ffe800";
const FLUO = "#24d6c3";
const INK = "#f4f0e6";
const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const rand = (a, b) => a + Math.random() * (b - a);

const el = (tag, cls) => {
  const n = document.createElement(tag);
  n.className = cls;
  n.setAttribute("aria-hidden", "true");
  return n;
};

// ---------- Platine (nœud unique, conservé d'un rendu à l'autre) ----------

const VINYL = (pass) => `
  <g class="${pass}">
    <circle cx="100" cy="100" r="93" fill="none" stroke="currentColor" stroke-width="10"/>
    <g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
      <circle cx="100" cy="100" r="74" stroke-dasharray="150 82.5"/>
      <circle cx="100" cy="100" r="58" stroke-dasharray="96 86.2" transform="rotate(64 100 100)"/>
    </g>
    <circle cx="100" cy="100" r="41" fill="currentColor"/>
  </g>`;

const platter = el("div", "platter");
platter.innerHTML = `
  <svg class="vinyl" viewBox="0 0 212 210" focusable="false">
    <circle cx="100" cy="100" r="97" class="vinyl-body"/>
    <g transform="translate(6 5)"><g class="turn">${VINYL("pass-fluo")}</g></g>
    <g class="turn">${VINYL("pass-ink")}
      <path class="vinyl-bolt" d="M108 68 82 106h15l-7 27 28-39h-15z"/>
    </g>
    <circle cx="100" cy="100" r="3.6" class="vinyl-body"/>
  </svg>
  <svg class="arm" viewBox="0 0 212 210" focusable="false">
    <g class="arm-move">
      <path d="M190 24 184 92 153 139" fill="none" stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="m158 127 10 7-14 21-10-7z" fill="${INK}"/>
    </g>
    <circle cx="190" cy="24" r="13" fill="${INK}"/><circle cx="190" cy="24" r="5" class="vinyl-body"/>
  </svg>`;

const turns = [...platter.querySelectorAll(".turn")];
const TOUR = 1.8; // 33 tours par minute

let angle = 0;
let speed = 0; // vitesse réelle, rejoint la cible avec l'inertie d'un vrai plateau
let cruise = 0;
let boost = 0;
let onScreen = true;
let spinId = 0;
let spinAt = 0;
function spin(now) {
  const dt = Math.min(0.05, Math.max(0, now - spinAt) / 1000);
  spinAt = now;
  const target = calm.matches || !onScreen ? 0 : cruise + boost;
  boost = Math.max(0, boost - dt * 3.2);
  speed += (target - speed) * Math.min(1, dt * (target > speed ? 5 : 2.6));
  if (target === 0 && speed < 0.01) speed = 0;
  angle = (angle + (speed * dt * 360) / TOUR) % 360;
  for (const g of turns) g.setAttribute("transform", `rotate(${angle.toFixed(2)} 100 100)`);
  spinId = speed || target ? requestAnimationFrame(spin) : 0;
}
function wakeSpin() {
  if (spinId) return;
  spinAt = performance.now();
  spinId = requestAnimationFrame(spin);
}
new IntersectionObserver(([e]) => {
  onScreen = e.isIntersecting;
  wakeSpin();
}).observe(platter);

const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const inView = (r) => r.width > 0 && r.bottom > 24 && r.top < innerHeight - 24 && r.right > 0 && r.left < innerWidth;
const disc = () => {
  const r = platter.getBoundingClientRect();
  return { x: r.left + r.width * (100 / 212), y: r.top + r.height * (100 / 210), r: r.width * (97 / 212), box: r };
};

platter.addEventListener("click", () => {
  boost = 5;
  wakeSpin();
  const d = disc();
  rays(d, 3, 60, 130);
});

// ---------- Calque plein écran : éclairs, étincelles, ondes ----------

const canvas = el("canvas", "fx-canvas");
const ctx = canvas.getContext("2d");
let items = [];
let drawId = 0;

function fit(c, w, h) {
  const k = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) {
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
  }
  c.getContext("2d").setTransform(k, 0, 0, k, 0, 0);
}

function add(item) {
  if (calm.matches || document.hidden) return;
  item.t0 = performance.now() + (item.delay ?? 0);
  items.push(item);
  if (!drawId) drawId = requestAnimationFrame(draw);
}

let drawAt = 0;
function draw(now) {
  fit(canvas, innerWidth, innerHeight);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const dt = Math.min(0.04, (now - drawAt) / 1000);
  drawAt = now;
  items = items.filter((i) => now - i.t0 < i.life);
  for (const i of items) if (now >= i.t0) i.draw((now - i.t0) / i.life, dt);
  drawId = items.length ? requestAnimationFrame(draw) : 0;
  if (!drawId) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

/** Ligne brisée entre deux points, par subdivision : l'écart diminue à chaque passe. */
function jagged(a, b, rough) {
  let pts = [a, b];
  let gap = Math.hypot(b.x - a.x, b.y - a.y) * rough;
  while (pts.length < 26 && gap > 3) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const off = rand(-gap, gap);
      next.push({ x: (p.x + q.x) / 2 - ((q.y - p.y) / len) * off, y: (p.y + q.y) / 2 + ((q.x - p.x) / len) * off }, q);
    }
    pts = next;
    gap *= 0.52;
  }
  return pts;
}

/** Trait plein qui s'affine vers la pointe : de l'encre, pas un halo. */
function streak(pts, width, dx, dy, color) {
  if (pts.length < 2) return;
  const left = [];
  const right = [];
  pts.forEach((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)];
    const o = pts[Math.max(i - 1, 0)];
    const len = Math.hypot(q.x - o.x, q.y - o.y) || 1;
    const w = (width / 2) * (1 - i / (pts.length - 1)) + 0.4;
    left.push([p.x + dx - ((q.y - o.y) / len) * w, p.y + dy + ((q.x - o.x) / len) * w]);
    right.unshift([p.x + dx + ((q.y - o.y) / len) * w, p.y + dy - ((q.x - o.x) / len) * w]);
  });
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [x, y] of [...left, ...right]) ctx.lineTo(x, y);
  ctx.fill();
}

function bolt(a, b, { width = 7, life = 380, delay = 0, rough = 0.16 } = {}) {
  const shapes = [jagged(a, b, rough), jagged(a, b, rough)];
  add({
    life,
    delay,
    draw(p) {
      const pts = shapes[p < 0.45 ? 0 : 1];
      const seen = pts.slice(0, Math.max(2, Math.ceil(pts.length * Math.min(1, p / 0.22))));
      const w = width * (p < 0.4 ? 1 : 1 - (p - 0.4) / 0.6);
      streak(seen, w, w * 0.7, w * 0.55, FLUO);
      streak(seen, w, 0, 0, YELLOW);
    },
  });
}

/** Éclairs qui partent du bord du disque. */
function rays(d, n, min, max, opt = {}) {
  const from = rand(0, Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const a = from + (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
    const len = rand(min, max);
    bolt(
      { x: d.x + Math.cos(a) * d.r * 0.96, y: d.y + Math.sin(a) * d.r * 0.96 },
      { x: d.x + Math.cos(a) * (d.r + len), y: d.y + Math.sin(a) * (d.r + len) },
      { width: 5, life: 280, ...opt, delay: (opt.delay ?? 0) + i * 18 },
    );
  }
}

function ring(c, to, { life = 750, width = 12, color = FLUO, from = 0 } = {}) {
  add({
    life,
    draw(p) {
      const e = 1 - (1 - p) ** 3;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.5, width * (1 - e));
      ctx.beginPath();
      ctx.arc(c.x, c.y, from + (to - from) * e, 0, Math.PI * 2);
      ctx.stroke();
    },
  });
}

const SHAPES = {
  bar: () => ctx.fillRect(-0.5, -0.17, 1, 0.34),
  dot: () => {
    ctx.beginPath();
    ctx.arc(0, 0, 0.36, 0, 7);
    ctx.fill();
  },
  record: () => {
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, 0.42, 0, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.13, 0, 7);
    ctx.fill();
  },
  note: () => {
    ctx.beginPath();
    ctx.ellipse(-0.18, 0.4, 0.24, 0.17, -0.35, 0, 7);
    ctx.fill();
    ctx.beginPath();
    for (const [x, y] of [[-0.02, 0.38], [-0.02, -0.6], [0.42, -0.36], [0.42, -0.12], [0.1, -0.3], [0.1, 0.38]]) ctx.lineTo(x, y);
    ctx.fill();
  },
  bolt: () => {
    ctx.beginPath();
    for (const [x, y] of [[0.12, -0.6], [-0.32, 0.08], [-0.04, 0.08], [-0.14, 0.6], [0.34, -0.12], [0.06, -0.12]]) ctx.lineTo(x, y);
    ctx.fill();
  },
};
const PARTY = ["bar", "bar", "dot", "record", "note", "note", "bolt"];

function piece(c, { shape, size, vx, vy, life, delay = 0, gravity = 1500 }) {
  const color = [YELLOW, YELLOW, FLUO, FLUO, INK][Math.floor(Math.random() * 5)];
  const turn = rand(-9, 9);
  let { x, y } = c;
  let angle = rand(0, 6);
  add({
    life,
    delay,
    draw(p, dt) {
      vx *= 1 - 1.5 * dt;
      vy = vy * (1 - 1.1 * dt) + gravity * dt;
      x += vx * dt;
      y += vy * dt;
      angle += turn * dt;
      const s = size * (p > 0.75 ? (1 - p) * 4 : 1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(s, s);
      ctx.fillStyle = ctx.strokeStyle = color;
      SHAPES[shape]();
      ctx.restore();
    },
  });
}

function sparks(c, n = 9, power = 260) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(power * 0.4, power);
    piece(c, { shape: i % 3 ? "bar" : "dot", size: rand(6, 11), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: rand(320, 560), gravity: 700 });
  }
}

function party(c) {
  const n = innerWidth < 700 ? 44 : 84;
  const reach = Math.max(innerWidth * 0.95, 460);
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.05);
    const v = rand(0.35, 1);
    piece(c, {
      shape: PARTY[i % PARTY.length],
      size: rand(15, 30),
      vx: Math.cos(a) * reach * v * 1.35,
      vy: Math.sin(a) * innerHeight * v * 1.5,
      life: rand(1300, 2100),
      delay: 110 + rand(0, 90),
      gravity: innerHeight * 2.1,
    });
  }
}

// ---------- Fil électrique : traverse la page derrière le disque ----------

const wire = el("canvas", "wire");
const wctx = wire.getContext("2d");
let live = 0; // tension affichée
let liveTarget = 0;
let wireId = 0;
let noise = [];
let noiseAt = 0;
let arcAt = 0;

function drawWire(now) {
  wireId = 0;
  if (!wire.isConnected) return;
  const w = wire.clientWidth;
  const h = wire.clientHeight;
  fit(wire, w, h);
  wctx.clearRect(0, 0, w, h);
  const step = 13;
  const n = Math.ceil(w / step) + 1;
  if (now - noiseAt > 55 || noise.length !== n) {
    noiseAt = now;
    noise = Array.from({ length: n }, () => rand(-1, 1));
  }
  const still = calm.matches;
  live = still ? liveTarget : live + (liveTarget - live) * 0.08;
  if (Math.abs(live - liveTarget) < 0.004) live = liveTarget;
  const t = still ? 0.4 : now / 1000;
  const beat = live * (0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 1.9)));
  const pts = noise.map((k, i) => {
    const x = i * step;
    return [x, h / 2 + beat * (Math.sin(x * 0.021 + t * 5.2) * h * 0.15 + Math.sin(x * 0.057 - t * 8.3) * h * 0.08 + k * h * 0.1)];
  });
  for (const [color, width, off] of [[FLUO, 4, 4], [YELLOW, 3, 0]]) {
    wctx.strokeStyle = color;
    wctx.lineWidth = width;
    wctx.lineJoin = "bevel";
    wctx.beginPath();
    for (const [x, y] of pts) wctx.lineTo(x + off, y + off * 0.8);
    wctx.stroke();
  }
  if (live > 0.8 && now > arcAt && onScreen) {
    if (arcAt) rays(disc(), Math.random() < 0.3 ? 2 : 1, 34, 95, { life: 240, width: 5 });
    arcAt = now + rand(900, 2300);
  }
  if (!still && !document.hidden && (live || liveTarget)) wireId = requestAnimationFrame(drawWire);
}
const wakeWire = () => {
  if (!wireId) wireId = requestAnimationFrame(drawWire);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) items = [];
  else wakeWire();
});
addEventListener("resize", wakeWire);

// ---------- Changement d'écran : l'encre part du disque et couvre la page ----------

const PLAN = {
  start: { time: 760, inks: [YELLOW, FLUO] },
  reveal: { time: 680, inks: [YELLOW, FLUO] },
  next: { time: 520, inks: [FLUO] },
  quit: { time: 460, inks: [FLUO] },
};
let running = null;
let flight = null;

/** Repeint la page. `kind` = nature du changement d'écran, ou null pour une simple mise à jour (aucune animation). */
export function swap(root, kind, paint, tap) {
  const plan = PLAN[kind];
  if (!plan) {
    paint();
    mount(root);
    return;
  }
  const box = platter.isConnected ? platter.getBoundingClientRect() : null;
  const seen = box && inView(box) ? box : null;
  running?.();

  // Copie inerte de l'ancien écran, dessous, le temps de la transition.
  const ghost = el("div", "fx-ghost");
  ghost.inert = true;
  for (const c of root.children) ghost.append(c.cloneNode(true));
  for (const n of ghost.querySelectorAll("[id]")) if (!n.closest("svg")) n.removeAttribute("id");
  for (const n of ghost.querySelectorAll(".platter")) n.remove();
  const y = scrollY;
  document.body.append(ghost);
  ghost.scrollTop = y;

  paint();
  mount(root);
  scrollTo(0, 0);

  const anims = [];
  const waves = [];
  const done = () => {
    if (running !== done) return;
    running = null;
    for (const a of anims) a.cancel();
    for (const n of [ghost, ...waves]) n.remove();
    root.classList.remove("fx-top");
  };
  running = done;

  if (calm.matches) {
    ghost.classList.add("fx-over");
    const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" });
    anims.push(a);
    a.onfinish = done;
    return;
  }

  const from = seen ? center(seen) : (tap ?? { x: innerWidth / 2, y: innerHeight / 2 });
  const r0 = seen ? seen.width / 2 : 0;
  const far = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y)) + 20;
  const grow = (n, delay) => {
    const at = `at ${from.x}px ${from.y}px`;
    const a = n.animate([{ clipPath: `circle(${r0}px ${at})` }, { clipPath: `circle(${far}px ${at})` }], {
      duration: plan.time,
      delay,
      easing: "cubic-bezier(0.3, 0.1, 0.2, 1)",
      fill: "both",
    });
    anims.push(a);
    return a;
  };
  plan.inks.forEach((color, i) => {
    const w = el("div", "fx-wave");
    w.style.background = color;
    document.body.append(w);
    waves.push(w);
    grow(w, i * 80);
  });
  root.classList.add("fx-top");
  grow(root, plan.inks.length * 80).onfinish = done;

  // Le disque vole de son ancienne place à la nouvelle.
  if (platter.isConnected) {
    flight?.cancel();
    const to = platter.getBoundingClientRect();
    const first = seen
      ? { transform: `translate(${seen.left - to.left}px, ${seen.top - to.top}px) scale(${seen.width / to.width})` }
      : { transform: `translate(${to.width * 0.25}px, -${to.height * 0.5}px) scale(0.5)`, opacity: 0 };
    flight = platter.animate([first, { transform: "none", opacity: 1 }], { duration: plan.time + 120, easing: EASE });
  }

  const source = { ...from, r: r0 };
  if (kind === "start") {
    rays(source, 6, far * 0.45, far * 0.8, { width: 11, life: 460 });
    boost = 5;
    wakeSpin();
  } else if (kind === "reveal") {
    rays(source, 8, far * 0.5, far * 0.95, { width: 15, life: 520 });
    party(from);
    boost = 4;
    wakeSpin();
  } else if (kind === "next") {
    rays(source, 3, 60, 150);
  }
}

function mount(root) {
  root.querySelector("[data-platter]")?.append(platter);
  root.querySelector("[data-wire]")?.append(wire);
}

// ---------- État du jeu → état des animations ----------

let wasPlaying = false;
let dropTimer = 0;
let strikeTimer = 0;

/** screen : home | play | gap | reveal. status : état de lecture. gapEnd et gap : fin et durée (ms) du décompte. */
export function sync(root, { screen, status, gapEnd, gap }) {
  const playing = status === "playing" && screen !== "home" && screen !== "gap";
  cruise = playing ? 1 : status === "loading" ? 0.45 : screen === "home" ? 0.4 : 0;
  // Le rendu vient de réinsérer la platine : sans cette lecture du style, le bras sauterait au lieu de se déplacer.
  if (platter.classList.contains("on") !== playing) void getComputedStyle(platter.querySelector(".arm-move")).transform;
  platter.classList.toggle("on", playing);
  wakeSpin();

  clearTimeout(dropTimer);
  if (playing && !wasPlaying) {
    // Le courant n'arrive que quand le diamant touche le disque.
    dropTimer = setTimeout(
      () => {
        liveTarget = 1;
        arcAt = 0;
        wakeWire();
        if (screen !== "play" || !platter.isConnected) return;
        const d = disc();
        sparks({ x: d.box.left + d.box.width * 0.7, y: d.box.top + d.box.height * 0.7 }, 10);
        bolt({ x: d.x - d.r, y: d.y }, { x: 0, y: d.y }, { width: 9, rough: 0.1 });
        bolt({ x: d.x + d.r, y: d.y }, { x: innerWidth, y: d.y }, { width: 9, rough: 0.1 });
      },
      calm.matches ? 0 : 420,
    );
  } else liveTarget = playing ? 1 : 0;
  wasPlaying = playing;
  wakeWire();

  // Décompte : la page se charge jusqu'à la prochaine chanson.
  if (gapEnd && !calm.matches) {
    const left = Math.max(0, gapEnd - Date.now());
    root.querySelector(".charge")?.animate([{ transform: `scaleY(${1 - left / gap})` }, { transform: "scaleY(1)" }], { duration: left, fill: "forwards" });
  }

  clearTimeout(strikeTimer);
  if (screen === "home") strikeTimer = setTimeout(strike, 5200);
}

/** Une seconde de moins : le chiffre se recale, une onde traverse la page. */
export function tick(node, n) {
  if (calm.matches) return;
  node.animate([{ transform: "scale(1.16)", textShadow: "0.2em 0.15em 0 #24d6c300" }, { transform: "none" }], { duration: 420, easing: EASE });
  const r = node.getBoundingClientRect();
  const c = center(r);
  ring(c, Math.hypot(innerWidth, innerHeight) * 0.6, { from: r.height * 0.4 });
  if (n <= 3) rays({ ...c, r: r.height * 0.5 }, 4 - n + 1, 40, 60 + (4 - n) * 50, { width: 6 });
}

// ---------- Accueil ----------

/** L'éclair saute du disque au titre, lettre après lettre. */
function strike() {
  clearTimeout(strikeTimer);
  strikeTimer = setTimeout(strike, rand(6500, 10000));
  const letters = [...document.querySelectorAll("#root .letters i")];
  if (!letters.length || calm.matches || document.hidden || running || !inView(platter.getBoundingClientRect())) return;
  const d = disc();
  const r = letters.at(-1).getBoundingClientRect();
  const a = Math.atan2(r.top + r.height / 2 - d.y, r.right - d.x);
  bolt({ x: d.x + Math.cos(a) * d.r, y: d.y + Math.sin(a) * d.r }, { x: r.right - r.width * 0.3, y: r.top + r.height * 0.4 }, { width: 8, rough: 0.3 });
  boost = 2.5;
  wakeSpin();
  volt([...letters].reverse(), 90);
}

const volt = (letters, delay) =>
  letters.forEach((n, i) =>
    n.animate(
      [
        { transform: "none" },
        { transform: "translateY(-0.09em) skewX(-7deg)", color: INK, textShadow: "0.15em 0.12em 0 #24d6c3", offset: 0.3 },
        { transform: "none" },
      ],
      { duration: 420, delay: delay + i * 45, easing: EASE },
    ),
  );

/** Première arrivée : le disque descend sur la platine, puis allume le titre. */
export function intro() {
  if (calm.matches || !platter.isConnected) return;
  flight = platter.animate([{ transform: "translateY(-70%) rotate(-50deg) scale(0.8)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 800, easing: EASE });
  boost = 4;
  wakeSpin();
  clearTimeout(strikeTimer);
  strikeTimer = setTimeout(strike, 950);
}

/** Petite étincelle sous le doigt : le geste est reçu. */
export function touch(x, y) {
  sparks({ x, y }, 7, 210);
  boost = Math.max(boost, 1.6);
  wakeSpin();
}

document.body.append(canvas);
