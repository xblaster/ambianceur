import { useEffect, useState, type FormEvent } from "react";
import { ROLE_LABELS, UNDERCOVER_LIMITS, type PublicSeat, type PublicUndercover } from "@ambianceur/shared";
import { Countdown } from "../components/Countdown";
import { Icon } from "../components/Icon";
import { AfterGame, Scores, StopButton } from "../components/PlayParts";
import { Stamp } from "../components/Stamp";
import { useLastCall, type LastCall } from "../lib/hooks";
import type { RoomActions } from "./Room";

const HIDE_MS = 8_000;

/** Le mot reste caché : on touche pour le voir, il se recache tout seul (les voisins regardent). */
function SecretWord({ you }: { you: PublicUndercover["you"] }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(false), HIDE_MS);
    return () => clearTimeout(id);
  }, [shown]);
  if (!you.playing) return <p className="spectator">Tu joues à la prochaine partie ! Regarde les autres bluffer.</p>;
  if (you.out) return <p className="spectator">Tu es éliminé. Chut, plus un mot !</p>;
  return (
    <button type="button" className={`secret-word ${shown ? "shown" : ""}`} aria-pressed={shown} onClick={() => setShown(!shown)}>
      {shown ? (
        <>
          <span className="secret-label">{you.isWhite ? "Tu es Mister White" : "Ton mot secret"}</span>
          <span className="secret-value">{you.isWhite ? "Aucun mot" : you.word}</span>
          <span className="secret-label">{you.isWhite ? "Écoute et bluffe" : "Touche pour cacher"}</span>
        </>
      ) : (
        <>
          <span className="secret-value">
            <Icon name="lock" size={26} /> Voir mon mot
          </span>
          <span className="secret-label">À l'abri des regards</span>
        </>
      )}
    </button>
  );
}

function Seat({ seat, you, speaking }: { seat: PublicSeat; you: boolean; speaking?: boolean }) {
  return (
    <li className={`seat ${seat.out ? "out" : ""} ${speaking ? "speaking" : ""}`} aria-current={speaking || undefined}>
      <Stamp avatar={seat.avatar} id={seat.id} dim={seat.out} />
      <span className="seat-copy">
        <span className="ranking-name">
          {seat.pseudo}
          {you && <span className="you"> (toi)</span>}
        </span>
        {seat.clues.length > 0 && <span className="seat-clues">{seat.clues.join(" · ")}</span>}
      </span>
      {seat.role && <span className="badge">{ROLE_LABELS[seat.role]}</span>}
      {seat.voted && <span className="badge">A voté</span>}
    </li>
  );
}

export function WordForm(props: {
  label: string;
  submit: string;
  optional?: boolean;
  max: number;
  /** Fin du temps : ce qui est déjà écrit part tout seul, rien n'est perdu. */
  lastCall?: LastCall;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  useLastCall(props.lastCall, () => {
    if (text.trim() !== "") props.onSubmit(text);
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    props.onSubmit(text);
  };
  return (
    <form className="word-form" onSubmit={submit}>
      <label className="field">
        <span>{props.label}</span>
        <input value={text} maxLength={props.max} autoComplete="off" enterKeyHint="send" onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!props.optional && text.trim() === ""}>
        {props.submit}
      </button>
    </form>
  );
}

export function UndercoverScreen({ state, send, clockOffset }: RoomActions) {
  const u = state.undercover!;
  const me = state.you.id;
  const seat = (id: string | null) => u.seats.find((s) => s.id === id);
  const speaker = seat(u.speakerId);
  const out = seat(u.lastVote?.outId ?? null);
  const canVote = u.you.playing && !u.you.out;
  const skipLabel = u.step === "clues" ? "Passer son tour" : u.step === "vote" ? "Clore le vote" : "Suite";

  return (
    <main className="screen undercover">
      <div className="round-meta">
        <span className="round-number">Tour {u.turn}</span>
        <div className="round-badges">
          <span className="badge badge-warmup">
            {u.counts.undercover} Undercover{u.counts.white > 0 && " · 1 Mister White"}
          </span>
        </div>
      </div>

      {(u.step === "clues" || u.step === "vote") && <SecretWord you={u.you} />}

      {u.step === "clues" && speaker && (
        <section aria-live="polite">
          <h1 className="question-text">{speaker.id === me ? "À toi : donne un indice" : `C'est à ${speaker.pseudo}`}</h1>
          {speaker.id === me ? (
            <WordForm
              key={u.turn}
              label="Dis-le à voix haute, ou écris-le si vous jouez à distance"
              submit="C'est dit"
              optional
              max={UNDERCOVER_LIMITS.clueMax}
              onSubmit={(text) => send({ type: "clue", text })}
            />
          ) : (
            <p className="hint">Un mot ou une courte phrase, sans jamais dire son mot secret.</p>
          )}
        </section>
      )}

      {u.step === "vote" && (
        <section>
          <h1 className="question-text">{u.revote ? "Égalité ! On revote" : "Qui est l'intrus ?"}</h1>
          {canVote && (
            <div className="vote-grid" role="radiogroup" aria-label="Joueur à éliminer">
              {u.seats
                .filter((s) => u.candidateIds.includes(s.id) && s.id !== me)
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={u.you.vote === s.id}
                    className={`vote-option ${u.you.vote === s.id ? "selected" : ""}`}
                    onClick={() => send({ type: "accuse", playerId: s.id })}
                  >
                    <Stamp avatar={s.avatar} id={s.id} size="md" />
                    <span className="vote-name">{s.pseudo}</span>
                  </button>
                ))}
            </div>
          )}
          <p className="hint">
            {canVote
              ? "Le vote est secret. Tu peux changer d'avis tant que tout le monde n'a pas voté."
              : "Les joueurs encore en jeu votent."}
          </p>
        </section>
      )}

      {u.step === "out" && (
        <section className="blind-stage" aria-live="assertive">
          {out ? (
            <>
              <p className="suspense">Éliminé</p>
              <Stamp avatar={out.avatar} id={out.id} size="xl" />
              <span className="overprint end-name">{out.pseudo}</span>
              <span className="plate">{out.role && ROLE_LABELS[out.role]}</span>
            </>
          ) : (
            <p className="big">Personne n'est éliminé</p>
          )}
          {u.lastVote && u.lastVote.tally.length > 0 && (
            <p className="hint">
              {u.lastVote.tally.map((t) => `${seat(t.playerId)?.pseudo} ${t.votes}`).join(" · ")}
            </p>
          )}
          {u.deadline !== null && (
            <Countdown deadline={u.deadline} total={UNDERCOVER_LIMITS.outMs} clockOffset={clockOffset} label="Suite dans" />
          )}
        </section>
      )}

      {u.step === "guess" && out && (
        <section aria-live="polite">
          <h1 className="question-text">
            {out.id === me ? "Dernière chance : quel est le mot des civils ?" : `${out.pseudo} tente de deviner le mot des civils`}
          </h1>
          {u.deadline !== null && (
            <Countdown deadline={u.deadline} total={UNDERCOVER_LIMITS.guessMs} clockOffset={clockOffset} />
          )}
          {out.id === me && (
            <WordForm
              label="Le mot des civils"
              lastCall={{ deadline: u.deadline, clockOffset }}
              submit="Je tente"
              max={UNDERCOVER_LIMITS.guessMax}
              onSubmit={(text) => send({ type: "guess", text })}
            />
          )}
        </section>
      )}

      <section className="block">
        <h2>{u.step === "clues" ? "Ordre de parole" : "Joueurs"}</h2>
        <ol className="seats">
          {u.seats.map((s) => (
            <Seat key={s.id} seat={s} you={s.id === me} speaking={s.id === u.speakerId} />
          ))}
        </ol>
      </section>

      {state.you.isHost && (
        <div className="actions-bottom">
          <div className="host-controls" role="group" aria-label="Contrôles de l'hôte">
            <button type="button" className="btn btn-small btn-secondary" onClick={() => send({ type: "skip" })}>
              {skipLabel}
            </button>
            <StopButton send={send} />
          </div>
        </div>
      )}
    </main>
  );
}

const WINNERS = { civils: "Les civils", infiltres: "Les intrus", white: "Mister White" } as const;

export function UndercoverEnd({ state, send }: RoomActions) {
  const u = state.undercover!;
  const result = u.result!;
  return (
    <main className="screen undercover-end">
      <section className="blind-stage">
        <p className="suspense">Victoire !</p>
        <span className="overprint end-name">{WINNERS[result.winner]}</span>
        <dl className="words">
          <div>
            <dt>Civils</dt>
            <dd>{result.civilWord}</dd>
          </div>
          <div>
            <dt>Undercover</dt>
            <dd>{result.undercoverWord}</dd>
          </div>
        </dl>
        {u.lastVote?.guess && <p className="hint">Mister White a proposé « {u.lastVote.guess} ».</p>}
      </section>
      <section className="block">
        <h2>Qui était qui</h2>
        <ol className="seats">
          {u.seats.map((s) => (
            <Seat key={s.id} seat={{ ...s, out: false, voted: false }} you={s.id === state.you.id} />
          ))}
        </ol>
      </section>
      <section className="block">
        <h2>Points de la soirée</h2>
        <Scores scores={u.scores} you={state.you.id} />
      </section>
      <AfterGame state={state} send={send} />
    </main>
  );
}
