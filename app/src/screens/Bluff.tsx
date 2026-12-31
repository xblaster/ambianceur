import { useState } from "react";
import { BLUFF, type PublicBluff } from "@ambianceur/shared";
import { Countdown } from "../components/Countdown";
import { Icon } from "../components/Icon";
import { AfterGame, Scores, StopButton, Winners } from "../components/PlayParts";
import { PlayerChip } from "../components/PlayerChip";
import type { RoomActions } from "./Room";
import { WordForm } from "./Undercover";

function Write({ bluff, send, clockOffset }: { bluff: PublicBluff } & Pick<RoomActions, "send" | "clockOffset">) {
  const [editing, setEditing] = useState(false);
  if (bluff.yourLie !== null && !editing) {
    return (
      <section className="lie-done" aria-live="polite">
        <p className="verdict">Ton mensonge : « {bluff.yourLie} »</p>
        <p className="hint">On attend les autres. Garde ton sérieux.</p>
        <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
          Changer
        </button>
      </section>
    );
  }
  return (
    <WordForm
      label="Invente une réponse crédible"
      submit="Envoyer mon mensonge"
      max={BLUFF.lieMax}
      lastCall={{ deadline: bluff.deadline, clockOffset }}
      onSubmit={(text) => {
        send({ type: "lie", text });
        setEditing(false);
      }}
    />
  );
}

function Results({ bluff, names }: { bluff: PublicBluff; names: (ids: string[]) => string }) {
  const lies = bluff.results.filter((r) => !r.truth).sort((a, b) => b.voterIds.length - a.voterIds.length);
  const truth = bluff.results.find((r) => r.truth)!;
  return (
    <>
      <section className="blind-stage" aria-live="polite">
        <p className="suspense">La vraie réponse</p>
        <h2 className="song-title overprint">{truth.text}</h2>
        <p className="hint">{truth.voterIds.length > 0 ? `Trouvée par ${names(truth.voterIds)}` : "Personne ne l'a trouvée !"}</p>
      </section>
      <ul className="lies">
        {lies.map((r) => (
          <li key={r.text}>
            <span className="song-option-title">{r.text}</span>
            <span className="game-sub">
              {r.authorIds.length > 0 ? `Inventé par ${names(r.authorIds)}` : "Inventé par le jeu"}
              {r.voterIds.length > 0 && (
                <>
                  {" · "}
                  <strong>a piégé {names(r.voterIds)}</strong>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function BluffScreen({ state, send, clockOffset }: RoomActions) {
  const bluff = state.bluff!;
  const me = state.you.id;
  const { step } = bluff;
  const names = (ids: string[]) =>
    ids.map((id) => (id === me ? "toi" : (state.players.find((p) => p.id === id)?.pseudo ?? "?"))).join(", ");
  const total = step === "write" ? BLUFF.writeMs : step === "vote" ? BLUFF.voteMs : BLUFF.revealMs;

  return (
    <main className="screen bluff" key={`${bluff.round}-${step}`}>
      <div className="round-meta">
        <span className="round-number">N°{String(bluff.round).padStart(2, "0")}</span>
        <div className="round-badges">
          <span className="badge badge-warmup">
            Bluff · {bluff.round}/{bluff.total}
          </span>
        </div>
      </div>

      {step !== "reveal" && bluff.deadline !== null && (
        <Countdown deadline={bluff.deadline} total={total} clockOffset={clockOffset} />
      )}
      <h1 className="question-text">{bluff.question}</h1>

      {step === "write" && <Write bluff={bluff} send={send} clockOffset={clockOffset} />}

      {step === "vote" && (
        <>
          <p className="hint">Une seule est vraie. Laquelle ?</p>
          <div className="song-options" role="radiogroup" aria-label="Réponses">
            {bluff.options.map((text, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={bluff.yourPick === i}
                className={`song-option ${bluff.yourPick === i ? "selected" : ""}`}
                disabled={bluff.yourOption === i}
                onClick={() => send({ type: "pick", choice: i })}
              >
                <span className="song-option-title">{text}</span>
                {bluff.yourOption === i && <span className="song-option-sub">Ton mensonge</span>}
              </button>
            ))}
          </div>
        </>
      )}

      {step !== "reveal" && (
        <section className="progress">
          <ul className="progress-avatars">
            {state.players.map((p) => (
              <li key={p.id}>
                <PlayerChip player={{ ...p, answered: bluff.doneIds.includes(p.id) }} compact you={p.id === me} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === "reveal" && (
        <>
          <Results bluff={bluff} names={names} />
          <Scores scores={bluff.scores} gains={bluff.gains} you={me} />
          {bluff.deadline !== null ? (
            <Countdown deadline={bluff.deadline} total={total} clockOffset={clockOffset} label="Suite dans" />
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
              className={`btn btn-small ${step === "reveal" ? "btn-plate" : "btn-secondary"}`}
              onClick={() => send({ type: "skip" })}
            >
              {step === "write" ? "Passer au vote" : step === "vote" ? "Révéler" : "Suite"}
            </button>
            {step === "reveal" && !state.paused && (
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

export function BluffEnd({ state, send }: RoomActions) {
  const { scores } = state.bluff!;
  return (
    <main className="screen blind-end">
      <Winners scores={scores} title="Meilleur menteur" />
      <Scores scores={scores} you={state.you.id} />
      <AfterGame state={state} send={send} />
    </main>
  );
}
