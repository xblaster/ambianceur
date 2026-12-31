import type { RoomActions } from "../screens/Room";
import { unlockAudio } from "../lib/blindSound";
import { Stamp } from "./Stamp";

export interface Score {
  playerId: string;
  pseudo: string;
  avatar: string;
  points: number;
}

export function Scores({ scores, gains, you }: { scores: Score[]; gains?: { playerId: string; points: number }[]; you: string }) {
  return (
    <ol className="scores">
      {scores.map((s) => {
        const gain = gains?.find((g) => g.playerId === s.playerId)?.points;
        return (
          <li key={s.playerId}>
            <Stamp avatar={s.avatar} id={s.playerId} />
            <span className="ranking-name">
              {s.pseudo}
              {s.playerId === you && <span className="you"> (toi)</span>}
            </span>
            {gain ? <span className="gain">+{gain}</span> : null}
            <span className="votes">{s.points}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Winners({ scores, title }: { scores: Score[]; title: string }) {
  const best = scores[0]?.points ?? 0;
  const winners = best > 0 ? scores.filter((s) => s.points === best) : [];
  return (
    <section className="blind-stage">
      <p className="suspense">{winners.length > 1 ? "Ex aequo !" : title}</p>
      {winners.length === 0 && <p className="big">Personne n'a marqué</p>}
      {winners.map((w) => (
        <div key={w.playerId} className="winner">
          <Stamp avatar={w.avatar} id={w.playerId} size="xl" />
          <span className="overprint end-name">{w.pseudo}</span>
          <span className="plate">{w.points} points</span>
        </div>
      ))}
    </section>
  );
}

export function StopButton({ send }: { send: RoomActions["send"] }) {
  return (
    <button
      type="button"
      className="btn btn-small btn-ghost"
      onClick={() => {
        if (window.confirm("Arrêter la partie pour tout le monde ?")) send({ type: "stop" });
      }}
    >
      Arrêter
    </button>
  );
}

/** Bas de l'écran des résultats : revanche ou retour au lobby pour changer de jeu, avec le même groupe. */
export function AfterGame({ state, send }: Pick<RoomActions, "state" | "send">) {
  if (!state.you.isHost) return <p className="waiting">L'hôte peut relancer une partie ou changer de jeu.</p>;
  return (
    <div className="actions-bottom dock">
      <button type="button" className="btn btn-secondary" onClick={() => send({ type: "stop" })}>
        Changer de jeu
      </button>
      <button
        type="button"
        className="btn btn-primary btn-xl"
        disabled={!state.canStart}
        onClick={() => {
          if (state.game === "blind") unlockAudio();
          send({ type: "start" });
        }}
      >
        {state.missingPlayers > 0 ? "Pas assez de joueurs" : "Rejouer"}
      </button>
    </div>
  );
}
