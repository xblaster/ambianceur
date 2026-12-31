import { useCallback, useEffect, useState } from "react";
import type { ClientMessage, PublicState } from "@ambianceur/shared";
import { findPreview } from "../../blind/music.js";

// Un seul élément audio pour toute la partie : une fois débloqué par un geste, iOS le laisse rejouer sans geste.
let audio: HTMLAudioElement | null = null;
let unlocked = false;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

function player(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
  }
  return audio;
}

/** À appeler dans le geste (clic) qui lance la partie. */
export function unlockAudio() {
  if (unlocked) return;
  const el = player();
  el.src = SILENT;
  Promise.resolve(el.play())
    .then(() => {
      unlocked = true;
    })
    .catch(() => {});
}

async function playFrom(url: string, restart: boolean) {
  const el = player();
  if (el.src !== url) el.src = url;
  else if (restart) el.currentTime = 0;
  await el.play();
}

export interface BlindSound {
  /** Ce téléphone joue la musique (l'hôte toujours, les autres s'ils le demandent). */
  speaker: boolean;
  /** Le navigateur attend un geste pour lancer le son. */
  blocked: boolean;
  listening: boolean;
  setListening: (on: boolean) => void;
  unblock: () => void;
}

export function useBlindSound(state: PublicState | null, send: (m: ClientMessage) => void): BlindSound {
  const blind = state?.phase === "play" ? state.blind : null;
  const isHost = !!state?.you.isHost;
  const [listening, setListeningState] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const speaker = isHost || listening;
  const token = blind?.token ?? 0;
  const step = blind?.step ?? null;
  const url = blind?.audioUrl ?? null;
  const search = blind?.search ?? null;

  // Hôte : chercher l'extrait, lancer le son, puis seulement prévenir la salle (le chrono part avec la musique).
  useEffect(() => {
    if (!isHost || step !== "loading" || !search) return;
    let stale = false;
    player().pause();
    void (async () => {
      const found = await findPreview(search).catch(() => null);
      if (stale) return;
      if (!found) return send({ type: "blindMissing", token });
      try {
        await playFrom(found.url, true);
        if (stale) return;
        setBlocked(false);
        send({ type: "blindReady", token, url: found.url });
      } catch (e) {
        if (stale) return;
        const name = (e as Error)?.name;
        if (name === "NotAllowedError") setBlocked(true);
        else if (name !== "AbortError") send({ type: "blindMissing", token });
      }
    })();
    return () => {
      stale = true;
    };
    // `search` change d'identité à chaque message : le jeton suffit à désigner le morceau.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, step, token, attempt, send]);

  // Tous les haut-parleurs suivent la salle : pause au buzz, reprise ensuite.
  useEffect(() => {
    if (step === null || !speaker || step === "buzzed" || (step === "loading" && !isHost)) {
      audio?.pause();
      return;
    }
    if (step === "loading" || !url) return;
    const el = player();
    if (el.src === url && (!el.paused || el.ended)) return;
    playFrom(url, false).then(
      () => setBlocked(false),
      (e: Error) => {
        if (e?.name === "NotAllowedError") setBlocked(true);
      },
    );
  }, [step, url, speaker, isHost, attempt]);

  useEffect(() => () => audio?.pause(), []);

  const unblock = useCallback(() => {
    unlockAudio();
    setBlocked(false);
    setAttempt((n) => n + 1);
  }, []);
  const setListening = useCallback((on: boolean) => {
    if (on) unlockAudio();
    setListeningState(on);
  }, []);

  return { speaker, blocked, listening, setListening, unblock };
}
