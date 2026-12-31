import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { PublicState } from "@ambianceur/shared";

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
    // WebKit ne connaît pas ces permissions.
    permissions: browser.browserType().name() === "chromium" ? ["clipboard-read", "clipboard-write"] : [],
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

/** Une seconde de son, au format que tous les navigateurs savent lire. */
function wav(): Buffer {
  const rate = 8_000;
  const data = Buffer.alloc(rate * 30);
  for (let i = 0; i < data.length; i++) data[i] = 128 + Math.round(20 * Math.sin(i / 3));
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export const lastState = (p: Player): PublicState => {
  for (let i = p.frames.length - 1; i >= 0; i--) {
    const m = JSON.parse(p.frames[i]!) as { type: string; state: PublicState };
    if (m.type === "state") return m.state;
  }
  throw new Error("aucun état reçu");
};

/** Remplace le catalogue Apple : renvoie toujours l'extrait du morceau demandé. */
export async function fakeItunes(p: Player) {
  await p.context.route("https://itunes.apple.com/**", (route) => {
    const s = lastState(p).blind!.search!;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        results: [
          {
            previewUrl: `https://audio-ssl.itunes.apple.com/test/${encodeURIComponent(s.id)}.wav`,
            trackName: s.title,
            artistName: s.artist,
            collectionName: s.key ?? "Album",
            releaseDate: `${s.year}-01-01`,
          },
        ],
      },
    });
  });
  await p.context.route("https://audio-ssl.itunes.apple.com/**", (route) =>
    route.fulfill({ contentType: "audio/wav", body: wav() }),
  );
}

export async function openRoom(browser: Browser, game: string, names: string[]): Promise<Player[]> {
  const host = await newPlayer(browser, names[0]);
  await host.page.getByRole("radio", { name: game }).click();
  await expectMobileFriendly(host.page);
  await host.page.getByRole("button", { name: "Créer une partie" }).click();
  await expect(host.page.locator(".room-code")).toBeVisible();
  const url = host.page.url();
  const guests = await Promise.all(
    names.slice(1).map(async (name) => {
      const p = await newPlayer(browser);
      await p.page.goto(url);
      await p.page.getByLabel("Ton pseudo").fill(name);
      await p.page.getByRole("button", { name: "Rejoindre la partie" }).click();
      return p;
    }),
  );
  await expect(host.page.locator(".player-list li")).toHaveCount(names.length);
  return [host, ...guests];
}

export const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/ecrans/${name}.png`, fullPage: true });
export const closeAll = (all: Player[]) => Promise.all(all.map((p) => p.context.close()));
