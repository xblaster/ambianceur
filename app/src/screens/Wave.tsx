import { useState, type CSSProperties } from "react";
import { WAVE, type PublicWave } from "@ambianceur/shared";
import { Countdown } from "../components/Countdown";
import { Icon } from "../components/Icon";
import { AfterGame, Scores, StopButton, Winners } from "../components/PlayParts";
import { PlayerChip } from "../components/PlayerChip";
import { useLastCall } from "../lib/hooks";
import type { RoomActions } from "./Room";

const at = (value: number) => ({ "--at": value }) as CSSProperties;

/** L'échelle entre les deux extrêmes : cible en bandes, curseur du joueur, traits des autres à la révélation. */
function Scale({ wave, value, onChange, you }: { wave: PublicWave; value?: number; onChange?: (v: number) => void; you: string }) {
  const revealed = wave.guesses.length > 0 || wave.step === "reveal";
  return (
    <div className={`wave-scale ${revealed ? "revealed" : ""}`}>
      <div className="wave-ends">
        <span>{wave.left}</span>
        <span>{wave.right}</span>
      </div>
      <div className="wave-track">
        {wave.target !== null &&
          [...WAVE.bands].reverse().map((b) => (
            <span key={b.within} className={`wave-band band-${b.points}`} style={{ ...at(wave.target!), "--half": b.within } as CSSProperties} />
          ))}
        {wave.guesses.map((g) => (
          <span key={g.playerId} className={`wave-mark ${g.playerId === you ? "mine" : ""}`} style={at(g.value)} />
        ))}
        {onChange && value !== undefined && (
          <input
            type="range"
            min={0}
            max={100}
            value={value}
            aria-label={`Ta position entre ${wave.left} et ${wave.right}`}
            onChange={(e) => onChange(Number(e.target.value))}
          />
        )}
      </div>
    </div>
  );
}

function Guess({ wave, send, clockOffset, you }: { wave: PublicWave; you: string } & Pick<RoomActions, "send" | "clockOffset">) {
  const [value, setValue] = useState(wave.yourValue ?? 50);
  const [moved, setMoved] = useState(false);
  const saved = wave.yourValue === value;
  // Curseur placé mais pas validé : il compte quand même à la fin du temps.
  useLastCall({ deadline: wave.deadline, clockOffset }, () => {
    if (moved && !saved) send({ type: "place", value });
  });
  const move = (v: number) => {
    setMoved(true);
    setValue(v);
  };
  return (
    <>
      <Scale wave={wave} value={value} onChange={move} you={you} />
      <button type="button" className="btn btn-primary btn-xl" disabled={saved} onClick={() => send({ type: "place", value })}>
        {saved ? "C'est noté" : wave.yourValue === null ? "Valider" : "Changer ma réponse"}
      </button>
    </>
  );
}

export function WaveScreen({ state, send, clockOffset }: RoomActions) {
  const wave = state.wave!;
  const me = state.you.id;
  const [clue, setClue] = useState("");
  const guide = state.players.find((p) => p.id === wave.guideId);
  const isGuide = wave.guideId === me;
  const mine = wave.gains.find((g) => g.playerId === me)?.points ?? 0;

  return (
    <main className="screen wave" key={`${wave.round}-${wave.guideId}`}>
      <div className="round-meta">
        <span className="round-number">N°{String(wave.round).padStart(2, "0")}</span>
        <div className="round-badges">
          <span className="badge badge-warmup">
            Longueur d'onde · {wave.round}/{wave.total}
          </span>
        </div>
      </div>

      {wave.step === "clue" &&
        (isGuide ? (
          <>
            <h1 className="question-text">Fais deviner où est la cible</h1>
            <Scale wave={wave} you={me} />
            <p className="hint">
              Trouve une chose qui se situe pile là. Dis-la à voix haute, ou écris-la si vous jouez à distance. Cache ton écran !
            </p>
            <form
              className="word-form"
              onSubmit={(e) => {
                e.preventDefault();
                send({ type: "clue", text: clue });
                setClue("");
              }}
            >
              <label className="field">
                <span>Ton indice (facultatif)</span>
                <input value={clue} maxLength={WAVE.clueMax} autoComplete="off" onChange={(e) => setClue(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-primary btn-xl">
                C'est dit
              </button>
            </form>
            <button type="button" className="btn btn-ghost" onClick={() => send({ type: "newCard" })}>
              Pas d'idée : autre échelle
            </button>
          </>
        ) : (
          <>
            <h1 className="question-text">{guide?.pseudo} cherche un indice</h1>
            <Scale wave={wave} you={me} />
            <p className="hint">Une cible est cachée quelque part sur cette échelle. L'indice dira où.</p>
          </>
        ))}

      {wave.step === "guess" && (
        <>
          {wave.deadline !== null && <Countdown deadline={wave.deadline} total={WAVE.guessMs} clockOffset={clockOffset} />}
          <h1 className="question-text">{wave.clue ? `« ${wave.clue} »` : `L'indice de ${guide?.pseudo}, il se place où ?`}</h1>
          {isGuide ? (
            <>
              <Scale wave={wave} you={me} />
              <p className="hint">Les autres placent leur curseur. Garde ton sérieux, ne dis rien de plus.</p>
            </>
          ) : (
            <Guess wave={wave} send={send} clockOffset={clockOffset} you={me} />
          )}
          <section className="progress">
            <ul className="progress-avatars">
              {state.players
                .filter((p) => p.id !== wave.guideId)
                .map((p) => (
                  <li key={p.id}>
                    <PlayerChip player={{ ...p, answered: wave.placedIds.includes(p.id) }} compact you={p.id === me} />
                  </li>
                ))}
            </ul>
          </section>
        </>
      )}

      {wave.step === "reveal" && (
        <>
          <h1 className="question-text">{wave.clue ? `« ${wave.clue} »` : "La cible était là"}</h1>
          <Scale wave={wave} you={me} />
          <p className="verdict" aria-live="polite">
            {isGuide
              ? ["Personne ne t'a suivi…", "Un peu flou, ton indice.", "Bien guidé !", "Quel guide !", "Sur la même longueur d'onde !"][mine]
              : wave.yourValue === null
                ? "Tu n'as pas répondu."
                : ["À côté !", "", "Pas loin.", "Tout près !", "En plein dedans !"][mine]}
          </p>
          <Scores scores={wave.scores} gains={wave.gains} you={me} />
          {wave.deadline !== null ? (
            <Countdown deadline={wave.deadline} total={WAVE.revealMs} clockOffset={clockOffset} label="Suite dans" />
          ) : (
            <p className="paused">
              <Icon name="pause" size={18} /> En pause
            </p>
          )}
        </>
      )}

      {state.you.isHost && (
        <div className="actions-bottom">
          <div className="host-controls" role="group" aria-label="Contrôles de l'hôte">
            <button
              type="button"
              className={`btn btn-small ${wave.step === "reveal" ? "btn-plate" : "btn-secondary"}`}
              onClick={() => send({ type: "skip" })}
            >
              {wave.step === "clue" ? "Guide suivant" : wave.step === "guess" ? "Révéler" : "Suite"}
            </button>
            {wave.step === "reveal" && !state.paused && (
              <button type="button" className="btn btn-small btn-secondary" onClick={() => send({ type: "pause" })}>
                <Icon name="pause" size={16} /> Pause
              </button>
            )}
            <StopButton send={send} />
          </div>
        </div>
      )}
    </main>
  );
}

export function WaveEnd({ state, send }: RoomActions) {
  const { scores } = state.wave!;
  return (
    <main className="screen blind-end">
      <Winners scores={scores} title="Le mieux branché" />
      <Scores scores={scores} you={state.you.id} />
      <AfterGame state={state} send={send} />
    </main>
  );
}
