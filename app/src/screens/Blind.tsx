import { BLIND_TIMES, type PublicBlind } from "@ambianceur/shared";
import { Countdown } from "../components/Countdown";
import { Icon } from "../components/Icon";
import { AfterGame, Scores, StopButton } from "../components/PlayParts";
import { PlayerChip } from "../components/PlayerChip";
import { Stamp } from "../components/Stamp";
import type { BlindSound } from "../lib/blindSound";
import type { RoomActions } from "./Room";

function Answer({ blind }: { blind: PublicBlind }) {
  const a = blind.answer;
  if (!a) return null;
  return (
    <div className="song-answer">
      <p className="song-year">{a.year}</p>
      <h1 className="song-title overprint">{a.work ?? a.title}</h1>
      <p className="plate">{a.work ? `${a.title} · ${a.artist}` : a.artist}</p>
    </div>
  );
}

export function BlindScreen({ state, send, clockOffset, sound }: RoomActions & { sound: BlindSound }) {
  const blind = state.blind!;
  const { step, mode, token } = blind;
  const isHost = state.you.isHost;
  const buzzer = state.players.find((p) => p.id === blind.buzzerId);
  const locked = blind.lockedIds.includes(state.you.id);
  const question = blind.guess === "oeuvre" ? "Quel film ou quelle série ?" : "C'est quoi, ce morceau ?";
  const players = mode === "choix" ? state.players : state.players.filter((p) => !p.isHost);

  return (
    <main className={`screen blind blind-${step}`} key={token}>
      <div className="round-meta">
        <span className="round-number">
          N°{String(blind.round).padStart(2, "0")}
        </span>
        <div className="round-badges">
          <span className="badge badge-warmup">
            Blind test · {blind.round}/{blind.total}
          </span>
        </div>
      </div>

      {sound.blocked && (
        <button type="button" className="btn btn-secondary" onClick={sound.unblock}>
          <Icon name="play" /> Activer le son
        </button>
      )}

      {step === "loading" && (
        <section className="blind-stage" aria-live="polite">
          <p className="suspense">Le disque arrive…</p>
        </section>
      )}

      {step === "playing" && (
        <>
          {blind.deadline !== null && (
            <Countdown deadline={blind.deadline} total={BLIND_TIMES.playMs} clockOffset={clockOffset} />
          )}
          <div className="waves" aria-hidden="true">
            {Array.from({ length: 13 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
          <h1 className="question-text">{question}</h1>
          {mode === "choix" ? (
            <div className="song-options" role="radiogroup" aria-label="Propositions">
              {blind.options.map((o, i) => (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={blind.yourChoice === i}
                  className={`song-option ${blind.yourChoice === i ? "selected" : ""}`}
                  disabled={blind.yourChoice !== null}
                  onClick={() => send({ type: "blindAnswer", token, choice: i })}
                >
                  <span className="song-option-title">{o.label}</span>
                  {o.sub && <span className="song-option-sub">{o.sub}</span>}
                </button>
              ))}
            </div>
          ) : isHost ? (
            <p className="hint">Tu arbitres : dès que quelqu'un buzze, la réponse s'affiche ici.</p>
          ) : (
            <button
              type="button"
              className="buzzer"
              disabled={locked}
              onClick={() => {
                navigator.vibrate?.(60);
                send({ type: "buzz", token });
              }}
            >
              {locked ? "Raté !" : "Buzz"}
            </button>
          )}
          {blind.yourChoice !== null && <p className="hint">Réponse enregistrée. On attend les autres.</p>}
        </>
      )}

      {step === "buzzed" && buzzer && (
        <section className="blind-stage" aria-live="assertive">
          <Stamp avatar={buzzer.avatar} id={buzzer.id} size="xl" />
          <p className="suspense">{buzzer.id === state.you.id ? "À toi, vite !" : `${buzzer.pseudo} répond`}</p>
          {isHost && (
            <>
              <Answer blind={blind} />
              <div className="judge">
                <button type="button" className="btn btn-secondary" onClick={() => send({ type: "judge", correct: false })}>
                  Faux
                </button>
                <button type="button" className="btn btn-primary" onClick={() => send({ type: "judge", correct: true })}>
                  Juste
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {step === "reveal" && (
        <>
          <section className="blind-stage" aria-live="polite">
            <Answer blind={blind} />
            {mode === "choix" && (
              <p className="verdict">
                {blind.yourChoice === null
                  ? "Tu n'as pas répondu."
                  : blind.yourChoice === blind.correct
                    ? "Bien joué !"
                    : `Raté : tu avais dit « ${blind.options[blind.yourChoice]?.label} ».`}
              </p>
            )}
            {blind.gains.length === 0 && <p className="hint">Personne n'a trouvé.</p>}
          </section>
          <Scores scores={blind.scores} gains={blind.gains} you={state.you.id} />
          {blind.deadline !== null ? (
            <Countdown
              deadline={blind.deadline}
              total={BLIND_TIMES.revealMs}
              clockOffset={clockOffset}
              label="Suite dans"
            />
          ) : (
            <p className="paused">
              <Icon name="pause" size={18} /> En pause
            </p>
          )}
        </>
      )}

      {step !== "reveal" && (
        <section className="progress">
          <ul className="progress-avatars">
            {players.map((p) => (
              <li key={p.id}>
                <PlayerChip
                  player={{ ...p, answered: blind.answeredIds.includes(p.id) }}
                  compact
                  you={p.id === state.you.id}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="actions-bottom">
        {!isHost && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-pressed={sound.listening}
            onClick={() => sound.setListening(!sound.listening)}
          >
            <Icon name={sound.listening ? "pause" : "play"} size={16} />
            {sound.listening ? "Couper le son ici" : "Écouter aussi sur ce téléphone"}
          </button>
        )}
        {isHost && (
          <div className="host-controls" role="group" aria-label="Contrôles de l'hôte">
            {step === "reveal" ? (
              <>
                <button type="button" className="btn btn-small btn-plate" onClick={() => send({ type: "skip" })}>
                  Suite
                </button>
                {!state.paused && (
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => send({ type: "pause" })}>
                    <Icon name="pause" size={16} /> Pause
                  </button>
                )}
              </>
            ) : (
              step !== "buzzed" && (
                <button type="button" className="btn btn-small btn-secondary" onClick={() => send({ type: "skip" })}>
                  {step === "loading" ? "Autre morceau" : "Passer"}
                </button>
              )
            )}
            <StopButton send={send} />
          </div>
        )}
      </div>
    </main>
  );
}

export function BlindEnd({ state, send }: RoomActions) {
  const { scores } = state.blind!;
  const best = scores[0]?.points ?? 0;
  const winners = best > 0 ? scores.filter((s) => s.points === best) : [];
  return (
    <main className="screen blind-end">
      <section className="blind-stage">
        <p className="suspense">{winners.length > 1 ? "Ex aequo !" : "Meilleure oreille"}</p>
        {winners.length === 0 && <p className="big">Personne n'a marqué</p>}
        {winners.map((w) => (
          <div key={w.playerId} className="winner">
            <Stamp avatar={w.avatar} id={w.playerId} size="xl" />
            <span className="overprint end-name">{w.pseudo}</span>
            <span className="plate">{w.points} points</span>
          </div>
        ))}
      </section>
      <Scores scores={scores} you={state.you.id} />
      <AfterGame state={state} send={send} />
    </main>
  );
}
