import { act, fireEvent, render, screen } from "@testing-library/react";
import type { PublicBluff, PublicState, PublicWave } from "@ambianceur/shared";
import { BluffScreen } from "../src/screens/Bluff";
import type { RoomActions } from "../src/screens/Room";
import { WaveScreen } from "../src/screens/Wave";

const player = { id: "p1", pseudo: "Léa", avatar: "🙂", isHost: false, connected: true, answered: false, spectator: false };
const actions = (patch: Partial<PublicState>, send: jest.Mock): RoomActions => ({
  state: { phase: "play", players: [player], you: { id: "p1", isHost: false }, ...patch } as unknown as PublicState,
  send,
  clockOffset: 0,
  openPropose: jest.fn(),
  openHelp: jest.fn(),
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const bluff = () =>
  ({ step: "write", round: 1, total: 6, question: "Q ?", deadline: Date.now() + 90_000, doneIds: [], yourLie: null }) as unknown as PublicBluff;
const wave = () =>
  ({ step: "guess", round: 1, total: 6, left: "Froid", right: "Chaud", clue: "", guideId: "p0", target: null, deadline: Date.now() + 75_000, placedIds: [], guesses: [], gains: [], scores: [], yourValue: null }) as PublicWave;

describe("fin du temps", () => {
  it("envoie le mensonge en cours de saisie, une seule fois", () => {
    const send = jest.fn();
    render(<BluffScreen {...actions({ bluff: bluff() }, send)} />);
    fireEvent.change(screen.getByLabelText("Invente une réponse crédible"), { target: { value: "Un chapeau" } });
    act(() => void jest.advanceTimersByTime(88_000));
    expect(send).not.toHaveBeenCalled();
    act(() => void jest.advanceTimersByTime(5_000));
    expect(send.mock.calls).toEqual([[{ type: "lie", text: "Un chapeau" }]]);
  });

  it("n'envoie rien si rien n'est écrit, ni un curseur jamais touché", () => {
    const send = jest.fn();
    render(<BluffScreen {...actions({ bluff: bluff() }, send)} />);
    render(<WaveScreen {...actions({ wave: wave() }, send)} />);
    act(() => void jest.advanceTimersByTime(95_000));
    expect(send).not.toHaveBeenCalled();
  });

  it("envoie le curseur placé mais pas validé", () => {
    const send = jest.fn();
    render(<WaveScreen {...actions({ wave: wave() }, send)} />);
    fireEvent.change(screen.getByRole("slider"), { target: { value: "82" } });
    act(() => void jest.advanceTimersByTime(74_000));
    expect(send.mock.calls).toEqual([[{ type: "place", value: 82 }]]);
  });
});
