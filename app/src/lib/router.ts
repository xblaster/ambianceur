import { useSyncExternalStore } from "react";

// Routage minimal : "/" (accueil), "/r/:code" (salle), "/admin" (Cloudflare Access) et "/admin/:key" (URL directe).

const listeners = new Set<() => void>();
let flash: string | null = null;

function subscribe(listener: () => void) {
  const onPop = () => {
    flash = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("popstate", onPop);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", onPop);
  };
}

export function navigate(path: string, message?: string) {
  flash = message ?? null;
  if (window.location.pathname !== path) window.history.pushState(null, "", path);
  for (const l of listeners) l();
}

/** Message à afficher sur l'écran atteint par la dernière navigation (ex. « Cette partie est terminée »). */
export function getFlash(): string | null {
  return flash;
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function roomCodeFromPath(path: string): string | null {
  const match = path.match(/^\/r\/([A-Za-z]{4})\/?$/);
  return match ? match[1]!.toUpperCase() : null;
}

export function isAdminAccessPath(path: string): boolean {
  return /^\/admin\/?$/.test(path);
}

export function adminKeyFromPath(path: string): string | null {
  const match = path.match(/^\/admin\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]!) : null;
}

export const roomUrl = (code: string) => `${window.location.origin}/r/${code}`;
