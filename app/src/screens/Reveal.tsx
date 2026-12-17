import { useEffect, useState, type CSSProperties } from "react";
import { DIRECTIONS, DIRECTION_LABELS, DURATIONS, LIMITS, PACK_LABELS, type Direction } from "@ambianceur/shared";
import { Countdown } from "../components/Countdown";
import { HostControls } from "../components/HostControls";
import { Icon } from "../components/Icon";
import { Stamp } from "../components/Stamp";
import type { RoomActions } from "./Room";

/** Instant où les deux passes d'encre se recalent (après « Et c'est… »). */
const REGISTER_MS = 800;

/** Tous les téléphones vibrent au même moment : la pièce entière lève la tête. */
function useRevealBuzz(key: number) {
  useEffect(() => {
    if (!("vibrate" in navigator)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => navigator.vibrate([40, 60, 120]), REGISTER_MS);
    return () => clearTimeout(id);
  }, [key]);
}

/** Texte imprimé en deux passes : jaune dessus, turquoise décalée dessous (ombre de texte sans flou). */
function Overprint({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`overprint ${className}`} style={{ "--chars": [...text].length } as CSSProperties}>
      {text}
    </span>
  );
}

export function RevealScreen(props: RoomActions) {
  const { state, send, clockOffset } = props;
  const reveal = state.reveal!;
  const result = reveal.result;
  const isHost = state.you.isHost;
  const currentDirection: Direction = state.direction ?? "crescendo";
  const isWarmup = reveal.warmup ?? reveal.number <= LIMITS.warmupRounds;
  const arcRound = reveal.arcRound ?? state.arcRound ?? 0;
  const arcTotal = reveal.arcTotal ?? LIMITS.arcRounds;
  const isWarmupEnd = reveal.number === LIMITS.warmupRounds;
  const isArcEnd = !isWarmup && arcRound === arcTotal;
  const isCheckpoint = isWarmupEnd || isArcEnd;

  const votes = state.directionVotes ?? ({} as Record<Direction, number>);
  const totalVotes = DIRECTIONS.reduce((sum, d) => sum + (votes[d] ?? 0), 0);
  let leadingDirection: Direction | null = null;
  let leadingVotes = 0;
  for (const d of DIRECTIONS) {
    const count = votes[d] ?? 0;
    if (count > leadingVotes) {
      leadingVotes = count;
      leadingDirection = d;
    }
  }
  const myVote = state.you.directionVote ?? null;
  const holdCount = state.holdCount ?? 0;
  const holdTarget = state.holdTarget ?? 3;
  const holdVoted = !!state.you.holdVoted;

  const [editingDirection, setEditingDirection] = useState(false);
  const showDirectionPicker = isCheckpoint || editingDirection;
  useRevealBuzz(reveal.number);

  const pickDirection = (d: Direction) => {
    if (isHost) {
      send({ type: "setDirection", direction: d });
    } else {
      send({ type: "voteDirection", direction: d });
    }
  };

  return (
    <main className="screen reveal" key={reveal.number}>
      <div className="round-meta">
        <span className="round-number">N°{String(reveal.number).padStart(2, "0")}</span>
        <div className="round-badges">
          {reveal.fromPlayer ? (
            <span className="badge">Question d'un joueur</span>
          ) : (
            <>
              {isWarmup ? (
                <span className="badge badge-warmup">
                  Échauffement {reveal.number}/{LIMITS.warmupRounds}
                </span>
              ) : (
                <span className="badge badge-warmup">
                  {DIRECTION_LABELS[currentDirection].title} · {arcRound}/{arcTotal}
                </span>
              )}
              {reveal.pack && reveal.pack !== "classique" && reveal.pack !== currentDirection && (
                <span className="badge">{PACK_LABELS[reveal.pack].title}</span>
              )}
            </>
          )}
        </div>
      </div>
      <p className="reveal-question">{reveal.text}</p>

      {result.kind === "vote" && (
        <section className="reveal-result">
          {result.ranking.length === 0 ? (
            <p className="big">Personne n'a voté !</p>
          ) : (
            <>
              <p className="suspense">{result.winnerIds.length > 1 ? "Ex aequo !" : "Et c'est…"}</p>
              <div className={`winners ${result.winnerIds.length > 1 ? "tie" : ""}`}>
                {result.ranking
                  .filter((r) => result.winnerIds.includes(r.playerId))
                  .map((r) => (
                    <div key={r.playerId} className="winner">
                      <Stamp avatar={r.avatar} id={r.playerId} size="xl" />
                      <Overprint text={r.pseudo} className="winner-name" />
                      <span className="plate winner-votes">{r.votes} voix</span>
                    </div>
                  ))}
              </div>
              <ol className="ranking">
                {result.ranking
                  .filter((r) => !result.winnerIds.includes(r.playerId))
                  .map((r, idx) => (
                    <li key={r.playerId} style={{ "--i": idx } as CSSProperties}>
                      <Stamp avatar={r.avatar} id={r.playerId} />
                      <span className="ranking-name">{r.pseudo}</span>
                      <span className="votes">{r.votes}</span>
                    </li>
                  ))}
              </ol>
            </>
          )}
          {result.noAnswer > 0 && <p className="hint">{result.noAnswer} sans réponse</p>}
        </section>
      )}

      {result.kind === "yesno" && (
        <section className="reveal-result yesno-result">
          <p className="big-number">
            <Overprint text={String(result.yes)} />
            <span className="big-unit">{result.yes > 1 ? "personnes" : "personne"}</span>
          </p>
          <p className="plate big-sub">sur {result.total} ont répondu « oui »</p>
          <div className="meter" aria-hidden>
            <div className="meter-fill" style={{ width: `${result.total ? (result.yes / result.total) * 100 : 0}%` }} />
          </div>
          {result.noAnswer > 0 && <p className="hint">{result.noAnswer} sans réponse</p>}
        </section>
      )}

      {result.kind === "insufficient" && (
        <section className="reveal-result">
          <p className="big">Pas assez de réponses</p>
          <p className="hint">Il en faut au moins 3 pour garder l'anonymat.</p>
        </section>
      )}

      <section className="block direction-block" aria-label="Orientation de la suite">
        {showDirectionPicker ? (
          <>
            <div className="direction-header">
              <h2>
                {isWarmupEnd
                  ? `Échauffement terminé — Cap sur ${LIMITS.arcRounds} questions`
                  : isArcEnd
                    ? `Nouveau cap (${LIMITS.arcRounds} questions)`
                    : isHost
                      ? "Choisir le cap"
                      : "Influencer le cap"}
              </h2>
              {!isCheckpoint && (
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditingDirection(false)}>
                  Fermer
                </button>
              )}
            </div>
            <p className="hint">
              {isHost
                ? "Touche un pack pour fixer la suite — les jauges montrent les envies du groupe en direct."
                : "Touche vers où tu veux aller pour influencer le groupe en direct (l'hôte garde la main)."}
            </p>
            <div className="direction-live-bar" aria-live="polite">
              <span>
                Cap actif : <strong>{DIRECTION_LABELS[currentDirection].title}</strong>
              </span>
              {leadingDirection && (
                <span>
                  Tendance joueurs : <strong>{DIRECTION_LABELS[leadingDirection].title}</strong> ({leadingVotes})
                </span>
              )}
            </div>
            <div className="direction-grid" role="radiogroup" aria-label="Sens d'évolution des questions">
              {DIRECTIONS.map((d) => {
                const isActive = currentDirection === d;
                const isMyVote = myVote === d;
                const count = votes[d] ?? 0;
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={isHost ? isActive : isMyVote}
                    className={`direction-option ${isActive ? "active" : ""} ${isMyVote ? "voted" : ""}`}
                    onClick={() => pickDirection(d)}
                  >
                    <span className="direction-top">
                      <span className="direction-title">{DIRECTION_LABELS[d].title}</span>
                      {count > 0 && (
                        <span className="direction-votes" aria-label={`${count} envie${count > 1 ? "s" : ""}`}>
                          {count}
                        </span>
                      )}
                    </span>
                    <span className="direction-sub">{DIRECTION_LABELS[d].subtitle}</span>
                    <span className="direction-tags">
                      {isActive && <span className="direction-tag">CAP</span>}
                      {isMyVote && <span className="direction-tag">TON CHOIX</span>}
                    </span>
                    {count > 0 && (
                      <span
                        className="direction-meter"
                        style={{ transform: `scaleX(${pct / 100})` }}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="direction-bar">
            <div className="direction-summary">
              <p>
                {isWarmup ? (
                  <>
                    Après l'échauffement : <strong>{DIRECTION_LABELS[currentDirection].title}</strong>
                  </>
                ) : (
                  <>
                    Cap ({arcRound}/{arcTotal}) : <strong>{DIRECTION_LABELS[currentDirection].title}</strong>
                  </>
                )}
              </p>
              {leadingDirection && (
                <p className="hint">
                  En live : <strong>{DIRECTION_LABELS[leadingDirection].title}</strong> ({leadingVotes}{" "}
                  {leadingVotes > 1 ? "voix" : "voix"})
                </p>
              )}
            </div>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditingDirection(true)}>
              {isHost ? "Changer de cap" : "Influencer"}
            </button>
          </div>
        )}
      </section>

      {reveal.deadline !== null ? (
        <>
          <Countdown deadline={reveal.deadline} total={DURATIONS.revealMs} clockOffset={clockOffset} label="Suite dans" />
          <button
            type="button"
            className={`btn btn-secondary btn-hold ${holdVoted ? "voted" : ""}`}
            aria-pressed={!isHost ? holdVoted : undefined}
            onClick={() => send({ type: "hold" })}
          >
            <Icon name="pause" size={18} />
            <span>2 secondes, faut qu'on en parle</span>
            {holdCount > 0 && (
              <span className="hold-count">
                {isHost ? holdCount : `${holdCount}/${holdTarget}`}
              </span>
            )}
          </button>
        </>
      ) : (
        <div className="paused-box">
          <p className="paused">
            <Icon name="pause" size={18} /> En pause
            {state.pausedBy && <span className="paused-by">· {state.pausedBy} veut qu'on en parle</span>}
          </p>
          {!isHost && <p className="hint">L'hôte a la main pour relancer la suite.</p>}
        </div>
      )}

      <div className="actions-bottom">
        <HostControls {...props} />
      </div>
    </main>
  );
}

export function EndScreen({ state }: RoomActions) {
  const noMore = state.notice?.kind === "no_more_questions";
  return (
    <main className="screen center end">
      <h1 className="end-title">
        <Overprint text="Fin de partie !" />
      </h1>
      <p>{noMore ? "Vous avez épuisé toutes les questions." : "Merci d'avoir joué."}</p>
      <p className="hint">Retour au lobby dans quelques secondes…</p>
    </main>
  );
}
