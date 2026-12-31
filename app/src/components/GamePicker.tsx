import { GAMES, GAME_LABELS, type Game } from "@ambianceur/shared";

export function GamePicker({ value, onChange }: { value: Game; onChange: (game: Game) => void }) {
  return (
    <div className="game-picker" role="radiogroup" aria-label="Choix du jeu">
      {GAMES.map((g) => (
        <button
          key={g}
          type="button"
          role="radio"
          aria-checked={g === value}
          className={`game-option ${g === value ? "on" : ""}`}
          onClick={() => onChange(g)}
        >
          <span className="game-title">{GAME_LABELS[g].title}</span>
          <span className="game-sub">
            {GAME_LABELS[g].subtitle} · dès {GAME_LABELS[g].minPlayers} joueurs
          </span>
        </button>
      ))}
    </div>
  );
}
