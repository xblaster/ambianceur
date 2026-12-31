import { expect, test, webkit, type Browser, type Page } from "@playwright/test";
import type { Game } from "@ambianceur/shared";
import { closeAll, fakeItunes, lastState, newPlayer, openRoom, type Player } from "./helpers";

/*
 * Ce que voient les invités, étape par étape, dans chaque jeu : lisible à 320 px, stable, réactif sur un téléphone lent.
 * Avec INVITE=webkit, l'invité observé tourne sur le moteur de Safari (iPhone).
 */
const GUEST = process.env.INVITE ?? "chromium";
const NAMES = ["Paul", "Léa", "Maximilien-Alexandr", "Inès", "Tom"];

async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __m: { gaps: number[]; cls: number } };
    w.__m = { gaps: [], cls: 0 };
    let last = performance.now();
    const frame = (t: number) => {
      if (t - last > 100) w.__m.gaps.push(Math.round(t - last));
      last = t;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__m.cls += e.value;
      }).observe({ type: "layout-shift" });
    } catch {
      // WebKit ne mesure pas les décalages.
    }
  });
}

/** Contrôle l'écran de l'invité à cette étape, et garde une image. */
async function look(p: Player, name: string) {
  await p.page.waitForTimeout(500);
  await p.page.screenshot({ path: `test-results/ecrans/invite-${GUEST}-${name}.png`, fullPage: true });
  await p.page.setViewportSize({ width: 320, height: 568 });
  const bad = await p.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    cut: [...document.querySelectorAll("main *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) && !e.closest(".wave-track") && e.textContent;
      })
      .map((e) => `${e.className}:${e.textContent!.slice(0, 20)}`),
    scroll: window.scrollY,
  }));
  await p.page.setViewportSize({ width: 360, height: 740 });
  expect(bad, name).toEqual({ overflow: 0, cut: [], scroll: 0 });
}

const step = (p: Player) => {
  const s = lastState(p);
  return `${s.phase}:${(s.blind ?? s.undercover ?? s.wave ?? s.bluff)?.step ?? ""}`;
};

async function setup(browser: Browser, title: string) {
  const all = await openRoom(browser, title, NAMES.slice(0, 4));
  const own = GUEST === "webkit" ? await webkit.launch() : browser;
  const guest = await newPlayer(own);
  await guest.page.goto(all[0]!.page.url());
  await guest.page.getByLabel("Ton pseudo").fill(NAMES[4]!);
  await guest.page.getByRole("button", { name: "Rejoindre la partie" }).click();
  await expect(guest.page.locator(".player-list li")).toHaveCount(5);
  if (GUEST === "chromium") {
    const cdp = await guest.context.newCDPSession(guest.page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  await watch(guest.page);
  const delays: number[] = [];
  /** Action de l'hôte, puis temps jusqu'à l'affichage chez l'invité. */
  const go = async (button: string, selector: string) => {
    const seen = guest.page.locator(selector).first().waitFor();
    const t = Date.now();
    await all[0]!.page.getByRole("button", { name: button, exact: true }).click();
    await seen;
    delays.push(Date.now() - t);
  };
  const end = async () => {
    const m = await guest.page.evaluate(() => (window as unknown as { __m: { gaps: number[]; cls: number } }).__m);
    console.log(`${GUEST} ${title}: délais ${delays.join("/")} ms, images > 100 ms : ${m.gaps.join("/") || "aucune"}, décalage ${m.cls.toFixed(3)}`);
    for (const d of delays) expect(d).toBeLessThan(1_500);
    await closeAll([...all, guest]);
    if (own !== browser) await own.close();
  };
  return { all: [...all, guest], host: all[0]!, guest, go, end };
}

const TITLES: Record<Game, string> = {
  questions: "Ambianceur",
  blind: "Blind test",
  undercover: "Undercover",
  wave: "Longueur d'onde",
  bluff: "Bluff",
};

test("invité : questions", async ({ browser }) => {
  const { all, guest, go, end } = await setup(browser, TITLES.questions);
  await look(guest, "questions-salon");
  await go("Lancer la partie", ".question-text");
  await look(guest, "questions-question");
  for (const p of all) await p.page.getByRole("radio").first().click();
  await expect.poll(() => step(guest)).toBe("reveal:");
  // Le tampon du gagnant arrive agrandi : on regarde une fois posé.
  await guest.page.waitForTimeout(1_500);
  await look(guest, "questions-revelation");
  await go("Suite", '.round-number:has-text("02")');
  await end();
});

for (const mode of ["À choix", "Au buzzer"]) {
  test(`invité : blind test ${mode}`, async ({ browser }) => {
    const { all, host, guest, go, end } = await setup(browser, TITLES.blind);
    await fakeItunes(host);
    await host.page.getByRole("radio", { name: mode }).click();
    await go("Lancer la partie", mode === "À choix" ? ".song-option" : ".buzzer");
    const id = mode === "À choix" ? "choix" : "buzzer";
    await look(guest, `blind-${id}`);
    if (mode === "À choix") for (const p of all) await p.page.locator(".song-option").first().click();
    else {
      await guest.page.getByRole("button", { name: "Buzz" }).click();
      await expect(guest.page.getByText("À toi, vite !")).toBeVisible();
      await look(guest, "blind-buzze");
      await host.page.getByRole("button", { name: "Juste" }).click();
    }
    await expect(guest.page.locator(".song-title")).toBeVisible();
    await guest.page.evaluate(() => window.scrollTo(0, 9_999));
    await go("Suite", mode === "À choix" ? ".song-option:not([disabled])" : ".buzzer");
    await look(guest, `blind-${id}-2`);
    await end();
  });
}

test("invité : undercover", async ({ browser }) => {
  const { all, host, guest, go, end } = await setup(browser, TITLES.undercover);
  await go("Lancer la partie", ".secret-word");
  await look(guest, "undercover-indices");
  for (let i = 0; i < 5; i++) {
    const u = lastState(host).undercover!;
    await go("Passer son tour", i < 4 ? `[aria-current]:not(:has-text("${u.seats.find((s) => s.id === u.speakerId)!.pseudo}"))` : ".vote-grid");
  }
  await look(guest, "undercover-vote");
  for (const p of all) await p.page.locator(".vote-option", { hasText: p === guest ? "Paul" : "Tom" }).click();
  await expect(guest.page.locator(".end-name")).toHaveText("Tom");
  await look(guest, "undercover-elimine");
  await host.page.getByRole("button", { name: "Suite" }).click();
  await expect.poll(() => step(guest)).not.toBe("play:out");
  await look(guest, `undercover-apres`);
  await end();
});

test("invité : longueur d'onde", async ({ browser }) => {
  const { all, host, guest, go, end } = await setup(browser, TITLES.wave);
  await go("Lancer la partie", ".wave-scale");
  for (let i = 0; i < 5 && lastState(host).wave!.guideId === lastState(guest).you.id; i++) await go("Guide suivant", ".wave-scale");
  await look(guest, "onde-attente");
  const w = lastState(host).wave!;
  const guide = all[NAMES.indexOf(lastState(host).players.find((p) => p.id === w.guideId)!.pseudo)]!;
  await guide.page.getByRole("button", { name: "C'est dit" }).click();
  await expect(guest.page.getByRole("slider")).toBeVisible();
  // Vrai geste : toucher l'échelle aux trois quarts.
  const box = (await guest.page.getByRole("slider").boundingBox())!;
  await guest.page.mouse.click(box.x + 14 + (box.width - 28) * 0.75, box.y + 40);
  expect(Math.abs(Number(await guest.page.getByRole("slider").inputValue()) - 75)).toBeLessThanOrEqual(2);
  await look(guest, "onde-curseur");
  for (const p of all) if (p !== guide) await p.page.getByRole("button", { name: "Valider" }).click();
  await expect(guest.page.locator(".wave-band")).toHaveCount(3);
  await look(guest, "onde-revelation");
  await go("Suite", '.round-number:has-text("02")');
  await end();
});

test("invité : bluff", async ({ browser }) => {
  const { all, guest, go, end } = await setup(browser, TITLES.bluff);
  await go("Lancer la partie", ".word-form");
  await look(guest, "bluff-ecrire");
  for (const [i, p] of all.entries()) {
    await p.page.getByLabel("Invente une réponse crédible").fill(`Une très longue réponse inventée par le joueur ${i}`);
    await p.page.getByRole("button", { name: "Envoyer mon mensonge" }).click();
  }
  await expect(guest.page.locator(".song-option")).toHaveCount(6);
  await look(guest, "bluff-vote");
  for (const p of all) await p.page.locator(".song-option:enabled").first().click();
  await expect(guest.page.locator(".song-title")).toBeVisible();
  await look(guest, "bluff-revelation");
  await guest.page.evaluate(() => window.scrollTo(0, 9_999));
  await go("Suite", '.round-number:has-text("02")');
  await look(guest, "bluff-2");
  await end();
});
