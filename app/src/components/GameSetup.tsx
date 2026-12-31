import {
  BLIND_ROUNDS,
  BLIND_THEMES,
  undercoverRoles,
  type BlindLevel,
  type BlindMode,
  type BlindSettings,
  type PublicState,
  type UndercoverSettings,
} from "@ambianceur/shared";
import type { RoomActions } from "../screens/Room";

const LEVELS: [BlindLevel, string][] = [
  ["tubes", "Tubes"],
  ["melange", "Mélange"],
  ["pointu", "Pointu"],
];
const MODES: [BlindMode, string][] = [
  ["choix", "À choix"],
  ["buzzer", "Au buzzer"],
];

function Segmented<T extends string | number | boolean>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="setup-field">
      <p className="setup-label">{props.label}</p>
      <div
        className="segmented"
        style={{ gridTemplateColumns: `repeat(${props.options.length}, 1fr)` }}
        role="radiogroup"
        aria-label={props.label}
      >
        {props.options.map(([value, text]) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={value === props.value}
            className={value === props.value ? "on" : ""}
            onClick={() => props.onChange(value)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

type Props = { state: PublicState; send: RoomActions["send"] };

export function BlindSetup({ state, send }: Props) {
  const settings = state.blindSettings;
  if (!settings) return null;
  const set = (patch: Partial<BlindSettings>) => send({ type: "setBlind", settings: { ...settings, ...patch } });
  const theme = BLIND_THEMES.find((t) => t.id === settings.theme) ?? BLIND_THEMES[0]!;
  const modeText =
    settings.mode === "choix"
      ? "Quatre propositions : tout le monde joue, l'hôte aussi. Les plus rapides marquent plus."
      : "Le premier qui buzze répond à voix haute. L'hôte arbitre et ne joue pas.";

  if (!state.you.isHost) {
    return (
      <section className="block">
        <h2>Programme</h2>
        <p>
          <strong>{theme.title}</strong> · {settings.rounds} morceaux · {MODES.find(([m]) => m === settings.mode)![1]}
        </p>
        <p className="hint">{modeText}</p>
      </section>
    );
  }
  return (
    <section className="block">
      <h2>Thème</h2>
      <div className="theme-grid" role="radiogroup" aria-label="Thème">
        {BLIND_THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={t.id === theme.id}
            className={`game-option ${t.id === theme.id ? "on" : ""}`}
            onClick={() => set({ theme: t.id })}
          >
            <span className="game-title">{t.title}</span>
            <span className="game-sub">{t.sub}</span>
          </button>
        ))}
      </div>
      <Segmented label="Réponses" value={settings.mode} options={MODES} onChange={(mode) => set({ mode })} />
      <p className="hint">{modeText}</p>
      {theme.kind !== "ecran" && (
        <Segmented label="Difficulté" value={settings.level} options={LEVELS} onChange={(level) => set({ level })} />
      )}
      <Segmented
        label="Morceaux"
        value={settings.rounds}
        options={BLIND_ROUNDS.map((n) => [n as number, String(n)] as const)}
        onChange={(rounds) => set({ rounds })}
      />
      <p className="hint">Le son sort de ce téléphone : monte le volume ou branche une enceinte.</p>
    </section>
  );
}

export function UndercoverSetup({ state, send }: Props) {
  const settings = state.undercoverSettings;
  if (!settings) return null;
  const set = (patch: Partial<UndercoverSettings>) =>
    send({ type: "setUndercover", settings: { ...settings, ...patch } });
  const players = Math.max(3, state.players.filter((p) => p.connected).length);
  const roles = undercoverRoles(players, settings);
  const summary = [
    `${roles.civil} civils`,
    `${roles.undercover} Undercover`,
    roles.white > 0 && "1 Mister White",
  ].filter(Boolean);
  return (
    <section className="block">
      <h2>Rôles</h2>
      <p>
        À {players} joueurs : <strong>{summary.join(" · ")}</strong>
      </p>
      {state.you.isHost && (
        <>
          <Segmented
            label="Undercover"
            value={settings.undercovers}
            options={[
              [0, "Auto"],
              [1, "1"],
              [2, "2"],
              [3, "3"],
            ]}
            onChange={(undercovers) => set({ undercovers })}
          />
          <Segmented
            label="Mister White"
            value={settings.white}
            options={[
              [true, "Avec"],
              [false, "Sans"],
            ]}
            onChange={(white) => set({ white })}
          />
        </>
      )}
      <p className="hint">Les civils restent toujours majoritaires. Mister White entre en jeu à partir de 5 joueurs.</p>
    </section>
  );
}
