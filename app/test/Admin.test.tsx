import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminPage } from "../src/screens/Admin";

const sampleQuestions = [
  { id: "soft-01", pack: "classique", category: "soft", type: "vote", text: "Qui serait le mieux en tutu ?" },
  { id: "diva-01", pack: "divas", category: "soft", type: "vote", text: "Qui connaît le plus de chansons de Céline Dion ?" },
];

describe("page d'administration directe", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("affiche Page introuvable si l'URL directe n'est pas valide (404)", async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 404, ok: false }) as typeof fetch;
    render(<AdminPage adminKey="mauvais" />);
    expect(await screen.findByText("Page introuvable")).toBeInTheDocument();
  });

  it("liste, filtre, supprime et restaure les questions sans écran de connexion", async () => {
    const user = userEvent.setup();
    global.fetch = jest.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/questions") && (!init || !init.method)) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ questions: sampleQuestions, removedIds: [] }),
        });
      }
      if (url.endsWith("/questions/diva-01") && init?.method === "PATCH") {
        const body = JSON.parse(init.body as string) as { removed: boolean };
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ removedIds: body.removed ? ["diva-01"] : [] }),
        });
      }
      return Promise.resolve({ status: 404, ok: false });
    }) as typeof fetch;

    render(<AdminPage adminKey="cle-secrete" />);
    expect(await screen.findByText("Qui serait le mieux en tutu ?")).toBeInTheDocument();
    expect(screen.getByText("Qui connaît le plus de chansons de Céline Dion ?")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Rechercher"), "Céline");
    expect(screen.queryByText("Qui serait le mieux en tutu ?")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Aucune question ne correspond à ces filtres.")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Supprimées/ }));
    expect(await screen.findByText("Qui connaît le plus de chansons de Céline Dion ?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restaurer" }));
    expect(await screen.findByText("Aucune question ne correspond à ces filtres.")).toBeInTheDocument();
  });

  it("affiche et actualise les statistiques de parties et de durées", async () => {
    const user = userEvent.setup();
    const stats = {
      roomsCreated: 12,
      gamesStarted: 9,
      gamesFinished: 7,
      totalDurationMs: 42 * 60_000,
      minDurationMs: 3 * 60_000,
      maxDurationMs: 14 * 60_000,
      totalRounds: 70,
      buckets: { under2m: 1, from2to10m: 4, from10to30m: 2, over30m: 0 },
      recent: [{ endedAt: Date.now() - 60_000, durationMs: 9 * 60_000, rounds: 10 }],
    };
    const refreshed = { ...stats, gamesStarted: 10, gamesFinished: 8 };

    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.endsWith("/questions")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ questions: sampleQuestions, removedIds: [], stats }),
        });
      }
      if (url.endsWith("/stats")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ stats: refreshed }),
        });
      }
      return Promise.resolve({ status: 404, ok: false });
    }) as typeof fetch;

    render(<AdminPage adminKey="cle-secrete" />);
    expect(await screen.findByText("Activité & durées")).toBeInTheDocument();
    expect(screen.getByText("12 salles créées")).toBeInTheDocument();
    expect(screen.getByText("6 min")).toBeInTheDocument();
    expect(screen.getByText("42 min")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Actualiser" }));
    expect(await screen.findByText("10")).toBeInTheDocument();
  });
});
