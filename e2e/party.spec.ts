import { expect, test } from "@playwright/test";
import { closeAll, expectMobileFriendly, fakeItunes, lastState, newPlayer, openRoom, shot, type Player } from "./helpers";

test("blind test à choix : son chez l'hôte, réponses, classement, puis changement de jeu", async ({ browser }) => {
  const all = await openRoom(browser, "Blind test", ["Paul", "Léa", "Max"]);
  const [host, lea, max] = all as [Player, Player, Player];
  await fakeItunes(host);
  await shot(host.page, "blind-lobby");
  await host.page.getByRole("radio", { name: "Années 80" }).click();
  await host.page.getByRole("radio", { name: "5", exact: true }).click();
  await expect(lea.page.getByText("Années 80")).toBeVisible();
  await expectMobileFriendly(host.page);
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();

  for (let round = 1; round <= 5; round++) {
    for (const p of all) await expect(p.page.locator(".song-option")).toHaveCount(4);
    if (round === 1) {
      await expectMobileFriendly(lea.page);
      await shot(lea.page, "blind-choix");
      const seen = JSON.stringify(lea.frames.map((f) => JSON.parse(f).state?.blind).filter(Boolean));
      expect(seen).not.toMatch(/"correct":\d|"answer":\{|"search":\{/);
    }
    for (const p of all) await p.page.locator(".song-option").first().click();
    await expect(max.page.locator(".song-title")).toBeVisible();
    if (round === 1) {
      await expect(host.page.locator(".song-title")).toBeVisible();
      await expectMobileFriendly(max.page);
      await shot(max.page, "blind-reponse");
    }
    await host.page.getByRole("button", { name: "Suite" }).click();
  }
  await expect(lea.page.getByText(/Meilleure oreille|Ex aequo/)).toBeVisible();
  await expectMobileFriendly(lea.page);
  await shot(lea.page, "blind-fin");

  await host.page.getByRole("button", { name: "Changer de jeu" }).click();
  await host.page.getByRole("radio", { name: "Undercover" }).click();
  await expect(max.page.locator(".game-summary")).toContainText("Undercover");
  await expect(max.page.locator(".player-list li")).toHaveCount(3);
  await closeAll(all);
});

test("blind test au buzzer : l'hôte arbitre", async ({ browser }) => {
  const all = await openRoom(browser, "Blind test", ["Paul", "Léa", "Max"]);
  const [host, lea, max] = all as [Player, Player, Player];
  await fakeItunes(host);
  await host.page.getByRole("radio", { name: "Au buzzer" }).click();
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();
  await shot(lea.page, "buzzer-attente");
  await lea.page.getByRole("button", { name: "Buzz" }).click();
  await expect(max.page.getByText("Léa répond")).toBeVisible();
  await expect(max.page.locator(".song-title")).toHaveCount(0);
  await expect(host.page.locator(".song-title")).toBeVisible();
  await shot(host.page, "buzzer-arbitre");
  await host.page.getByRole("button", { name: "Faux" }).click();
  await expect(lea.page.getByRole("button", { name: "Raté !" })).toBeDisabled();
  await max.page.getByRole("button", { name: "Buzz" }).click();
  await host.page.getByRole("button", { name: "Juste" }).click();
  await expect(lea.page.locator(".scores li").first()).toContainText("Max");
  await expect(lea.page.locator(".gain")).toHaveText("+10");
  await closeAll(all);
});

test("undercover à 5 : mots secrets, indices, vote, fin et revanche", async ({ browser }) => {
  const names = ["Paul", "Léa", "Max", "Inès", "Tom"];
  const all = await openRoom(browser, "Undercover", names);
  const host = all[0]!;
  await shot(host.page, "undercover-lobby");
  await expect(all[1]!.page.getByText("3 civils · 1 Undercover · 1 Mister White")).toBeVisible();
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();

  const words: string[] = [];
  for (const p of all) {
    await p.page.getByRole("button", { name: "Voir mon mot" }).click();
    words.push((await p.page.locator(".secret-value").textContent())!);
  }
  await shot(all[1]!.page, "undercover-mot");
  expect(words.filter((w) => w === "Aucun mot")).toHaveLength(1);
  const count = (w: string) => words.filter((x) => x === w).length;
  const civil = words.find((w) => count(w) === 3)!;
  expect(civil).toBeTruthy();
  const undercover = names[words.findIndex((w) => w !== "Aucun mot" && w !== civil)]!;
  const white = names[words.indexOf("Aucun mot")]!;

  const byName = (name: string) => all[names.indexOf(name)]!;
  const speak = async (count: number) => {
    for (let i = 0; i < count; i++) {
      const u = lastState(host).undercover!;
      const name = u.seats.find((s) => s.id === u.speakerId)!.pseudo;
      const page = byName(name).page;
      await page.getByLabel(/Dis-le à voix haute/).fill(`indice ${i}`);
      await page.getByRole("button", { name: "C'est dit" }).click();
      await expect.poll(() => lastState(host).undercover!.speakerId).not.toBe(u.speakerId);
    }
  };
  const accuse = async (target: string, voters: string[]) => {
    for (const v of voters) {
      const name = v === target ? voters.find((x) => x !== target)! : target;
      await byName(v).page.getByRole("radio", { name }).click();
    }
    for (const p of all) await expect(p.page.locator(".end-name")).toHaveText(target);
  };

  await speak(5);
  await expectMobileFriendly(all[1]!.page);
  await shot(all[1]!.page, "undercover-vote");
  await accuse(white, names);
  await shot(host.page, "undercover-elimine");
  await host.page.getByRole("button", { name: "Suite" }).click();
  await byName(white).page.getByLabel("Le mot des civils").fill("zzz");
  await byName(white).page.getByRole("button", { name: "Je tente" }).click();
  await expect(host.page.getByText("Tour 2")).toBeVisible();
  await speak(4);
  await accuse(undercover, names.filter((n) => n !== white));
  await host.page.getByRole("button", { name: "Suite" }).click();
  for (const p of all) await expect(p.page.locator(".end-name")).toHaveText("Les civils");
  await expect(host.page.locator(".words")).toContainText(civil);
  await shot(host.page, "undercover-fin");
  await host.page.getByRole("button", { name: "Rejouer" }).click();
  await expect(all[2]!.page.getByRole("button", { name: "Voir mon mot" })).toBeVisible();
  await closeAll(all);
});

test("longueur d'onde : indice, curseurs, révélation, classement", async ({ browser }) => {
  const names = ["Paul", "Léa", "Max"];
  const all = await openRoom(browser, "Longueur d'onde", names);
  const host = all[0]!;
  await expect(host.page.getByRole("region", { name: "Règles à lire au groupe" })).toContainText("Le guide voit une cible");
  await expect(all[1]!.page.getByText("À lire au groupe")).toHaveCount(0);
  await expectMobileFriendly(host.page);
  await shot(host.page, "onde-salon");
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();
  for (let n = 1; n <= 6; n++) {
    await expect(host.page.locator(".round-number")).toHaveText(`N°0${n}`);
    await expect.poll(() => lastState(host).wave?.step).toBe("clue");
    const w = lastState(host).wave!;
    const guide = all[names.indexOf(lastState(host).players.find((p) => p.id === w.guideId)!.pseudo)]!;
    const others = all.filter((p) => p !== guide);
    await expect(guide.page.locator(".wave-band")).toHaveCount(3);
    await expect(others[0]!.page.locator(".wave-band")).toHaveCount(0);
    if (n === 1) {
      await expectMobileFriendly(guide.page);
      await shot(guide.page, "onde-guide");
    }
    await guide.page.getByLabel(/Ton indice/).fill("Un café oublié");
    await guide.page.getByRole("button", { name: "C'est dit" }).click();
    for (const [i, p] of others.entries()) {
      await p.page.getByRole("slider").fill(String(30 + i * 25));
      if (n === 1 && i === 0) {
        await expectMobileFriendly(p.page);
        await shot(p.page, "onde-curseur");
        // La poignée doit pouvoir atteindre les deux bouts de l'échelle, centrée dessus.
        const [track, input] = await p.page.evaluate(() =>
          [".wave-track", ".wave-track input"].map((q) => document.querySelector(q)!.getBoundingClientRect().width),
        );
        expect(Math.abs(input! - 28 - track!)).toBeLessThan(5);
      }
      await p.page.getByRole("button", { name: "Valider" }).click();
    }
    for (const p of all) await expect(p.page.locator(".wave-mark")).toHaveCount(2);
    if (n === 1) {
      await others[0]!.page.waitForTimeout(600);
      await shot(others[0]!.page, "onde-revelation");
    }
    await host.page.getByRole("button", { name: "Suite" }).click();
  }
  await expect(host.page.getByRole("button", { name: "Rejouer" })).toBeVisible();
  await closeAll(all);
});

test("bluff : mensonges, vote, révélation, classement", async ({ browser }) => {
  const names = ["Paul", "Léa", "Max"];
  const all = await openRoom(browser, "Bluff", names);
  const [host, lea, max] = all as [Player, Player, Player];
  await expect(host.page.getByText("À lire au groupe")).toBeInViewport();
  await shot(host.page, "bluff-salon");
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();
  for (let n = 1; n <= 6; n++) {
    for (const [i, p] of all.entries()) {
      await expect(p.page.locator(".round-number")).toHaveText(`N°0${n}`);
      if (n === 1 && i === 1) {
        await expectMobileFriendly(p.page);
        await shot(p.page, "bluff-ecrire");
      }
      await p.page.getByLabel("Invente une réponse crédible").fill(`Un mensonge de ${names[i]}`);
      await p.page.getByRole("button", { name: "Envoyer mon mensonge" }).click();
      if (n === 1 && i === 1) await shot(p.page, "bluff-attente");
    }
    for (const p of all) await expect(p.page.locator(".song-option")).toHaveCount(4);
    if (n === 1) {
      expect(JSON.stringify(lastState(max).bluff)).not.toMatch(/"truth"|authorIds/);
      await expectMobileFriendly(lea.page);
      await shot(lea.page, "bluff-vote");
    }
    await host.page.getByRole("radio", { name: "Un mensonge de Léa" }).click();
    await lea.page.getByRole("radio", { name: "Un mensonge de Max" }).click();
    await expect(max.page.getByRole("radio", { name: "Un mensonge de Max" })).toBeDisabled();
    await max.page.getByRole("radio", { name: "Un mensonge de Léa" }).click();
    for (const p of all) await expect(p.page.locator(".song-title")).toBeVisible();
    await expect(lea.page.getByText("a piégé Paul, Max")).toBeVisible();
    if (n === 1) {
      await expectMobileFriendly(max.page);
      await max.page.waitForTimeout(600);
      await shot(max.page, "bluff-revelation");
    }
    await host.page.getByRole("button", { name: "Suite" }).click();
  }
  await expect(max.page.locator(".end-name")).toHaveText("Léa");
  await shot(max.page, "bluff-fin");
  await closeAll(all);
});

test("accueil : rejoindre avec un code se voit sans défiler", async ({ browser }) => {
  const p = await newPlayer(browser, "Paul");
  await expect(p.page.getByLabel("Code de la partie")).toBeInViewport({ ratio: 0.5 });
  await shot(p.page, "accueil");
  await closeAll([p]);
});

test("changement de thème : fin d'échauffement, puis en cours de bloc", async ({ browser }) => {
  const all = await openRoom(browser, "Ambianceur", ["Paul", "Léa", "Max"]);
  const [host, lea] = all as [Player, Player];
  await host.page.getByRole("button", { name: "Lancer la partie" }).click();
  const button = (name: string) => host.page.getByRole("button", { name, exact: true });
  for (let n = 1; n <= 2; n++) {
    await expect(host.page.locator(".round-number")).toHaveText(`N°0${n}`);
    await button("Passer").click();
  }
  await expect(host.page.locator(".round-number")).toHaveText("N°03");
  await button("Révéler").click();
  const titles = (p: Player) => p.page.locator(".direction-title").allTextContents();
  await expect(lea.page.locator(".direction-option")).toHaveCount(6);
  const themes = await titles(host);
  expect(await titles(lea)).toEqual(themes);
  expect(themes).not.toContain("Sans filtre");
  const cell = (p: Player, title: string) => p.page.locator(".direction-option").filter({ hasText: title });
  await cell(lea, themes[1]!).click();
  await expect(host.page.getByText(/Tendance joueurs/)).toContainText(themes[1]!);
  await expectMobileFriendly(host.page);
  await shot(lea.page, "theme-vote");
  await cell(host, themes[2]!).click();
  await expect(cell(host, themes[2]!)).toBeChecked();
  await shot(host.page, "theme-choix-hote");
  await button("Suite").click();
  await expect(lea.page.getByText(`${themes[2]} · 1/10`)).toBeVisible();
  await button("Révéler").click();
  await button("Changer de thème").click();
  await expect(lea.page.getByText("En pause")).toBeVisible();
  await shot(host.page, "theme-en-cours");
  await cell(host, themes[3]!).click();
  await expect(lea.page.getByText(`${themes[3]} · 2/10`)).toBeVisible();
  await closeAll(all);
});

test("blind test sur un seul téléphone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.goto("/blind/");
  await expect(page).toHaveTitle(/Blind test/);
  await page.getByRole("radio", { name: /Disney/ }).click();
  await shot(page, "solo-accueil");
  await page.getByRole("button", { name: "C'est parti" }).click();
  await expect(page.getByRole("button", { name: "Révéler" })).toBeVisible();
  await page.getByRole("button", { name: "Révéler" }).click();
  await expect(page.locator(".reveal-title")).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
