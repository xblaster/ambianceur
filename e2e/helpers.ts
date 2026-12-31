import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export interface Player {
  context: BrowserContext;
  page: Page;
  /** Trames WebSocket reçues par ce joueur. */
  frames: string[];
}

export async function newPlayer(browser: Browser, pseudo?: string, avatar?: string): Promise<Player> {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await context.addInitScript(() => {
    // Trace les demandes de Wake Lock (écran allumé).
    const w = window as unknown as { __wakeLock: number };
    w.__wakeLock = 0;
    const fake = { request: async () => ((w.__wakeLock += 1), { release: async () => {} }) };
    Object.defineProperty(navigator, "wakeLock", { value: fake, configurable: true });
  });
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  const frames: string[] = [];
  page.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  if (pseudo) {
    await page.goto("/");
    if (avatar) {
      await page.getByRole("button", { name: /avatar/i }).click();
      await page.getByRole("option", { name: avatar }).click();
    }
    await page.getByLabel("Ton pseudo").fill(pseudo);
    await page.getByRole("button", { name: "C'est parti" }).click();
    await expect(page.getByRole("button", { name: "Créer une partie" })).toBeVisible();
  }
  return { context, page, frames };
}

/** Vérifie la contrainte mobile-first : pas de défilement horizontal, cibles tactiles >= 48 px. */
export async function expectMobileFriendly(page: Page) {
  const report = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const small = [...document.querySelectorAll("button, input, textarea, label.category")]
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      // offsetHeight : taille de mise en page, insensible aux animations (transform)
      .map((el) => ({ el, h: (el as HTMLElement).offsetHeight }))
      .filter(({ el, h }) => (el as HTMLInputElement).type !== "checkbox" && h < 48)
      .map(({ el, h }) => `${el.tagName}:${(el.textContent ?? "").trim().slice(0, 20)}:${h}`);
    return { overflow, small };
  });
  expect(report.overflow, "défilement horizontal").toBeLessThanOrEqual(0);
  expect(report.small, "cibles tactiles < 48 px").toEqual([]);
}
