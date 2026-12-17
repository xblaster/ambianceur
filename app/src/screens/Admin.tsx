import { useEffect, useMemo, useState } from "react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  PACKS,
  PACK_LABELS,
  emptyAdminStats,
  type AdminStats,
  type Category,
  type Pack,
  type Question,
  type QuestionType,
} from "@ambianceur/shared";
import { Icon } from "../components/Icon";
import { LogoMark } from "../components/LogoMark";
import {
  fetchAdminQuestions,
  fetchAdminStats,
  restoreAllAdminQuestions,
  setAdminQuestionRemoved,
} from "../lib/api";
import { navigate } from "../lib/router";

type StatusFilter = "active" | "removed" | "all";
const PAGE_STEP = 50;

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec} s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) return remSec > 0 && totalMin < 5 ? `${totalMin} min ${remSec} s` : `${totalMin} min`;
  const hours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  return `${hours} h ${String(remMin).padStart(2, "0")}`;
}

function formatEndedAt(ts: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(ts);
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace("T", " ");
  }
}

export function AdminPage({ adminKey }: { adminKey: string | null }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [stats, setStats] = useState<AdminStats>(emptyAdminStats);
  const [refreshingStats, setRefreshingStats] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [packFilter, setPackFilter] = useState<Pack | "all">("all");
  const [catFilter, setCatFilter] = useState<Category | "all">("all");
  const [typeFilter, setTypeFilter] = useState<QuestionType | "all">("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setNotFound(false);
    fetchAdminQuestions(adminKey)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setNotFound(true);
          return;
        }
        setQuestions(data.questions);
        setRemovedIds(data.removedIds);
        if (data.stats) setStats(data.stats);
      })
      .catch(() => {
        if (!cancelled) setError("Impossible de charger le catalogue.");
      });
    return () => {
      cancelled = true;
    };
  }, [adminKey]);

  const refreshStats = async () => {
    setRefreshingStats(true);
    try {
      const next = await fetchAdminStats(adminKey);
      if (next) setStats(next);
    } catch {
      setError("Impossible d'actualiser les statistiques.");
    } finally {
      setRefreshingStats(false);
    }
  };

  const removedSet = useMemo(() => new Set(removedIds), [removedIds]);

  const filtered = useMemo(() => {
    if (!questions) return [];
    const needle = query.trim().toLowerCase();
    return questions.filter((q) => {
      const isRemoved = removedSet.has(q.id);
      if (statusFilter === "active" && isRemoved) return false;
      if (statusFilter === "removed" && !isRemoved) return false;
      if (packFilter !== "all" && (q.pack ?? "classique") !== packFilter) return false;
      if (catFilter !== "all" && q.category !== catFilter) return false;
      if (typeFilter !== "all" && q.type !== typeFilter) return false;
      if (needle && !q.text.toLowerCase().includes(needle) && !q.id.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [questions, removedSet, statusFilter, packFilter, catFilter, typeFilter, query]);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [statusFilter, packFilter, catFilter, typeFilter, query]);

  const toggleRemoved = async (id: string, removed: boolean) => {
    setBusyId(id);
    setError(null);
    try {
      const next = await setAdminQuestionRemoved(adminKey, id, removed);
      setRemovedIds(next);
    } catch {
      setError("Impossible de mettre à jour cette question.");
    } finally {
      setBusyId(null);
    }
  };

  const restoreAll = async () => {
    if (!window.confirm(`Restaurer les ${removedIds.length} questions supprimées ?`)) return;
    setBusyId("__all__");
    setError(null);
    try {
      const next = await restoreAllAdminQuestions(adminKey);
      setRemovedIds(next);
    } catch {
      setError("Impossible de restaurer les questions.");
    } finally {
      setBusyId(null);
    }
  };

  const exportJson = () => {
    if (!questions) return;
    const active = questions.filter((q) => !removedSet.has(q.id));
    const blob = new Blob([JSON.stringify(active, null, 1) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "questions.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (notFound) {
    return (
      <main className="screen center">
        <h1 className="big">Page introuvable</h1>
        <button type="button" className="btn btn-primary" onClick={() => navigate("/")}>
          Retour à l'accueil
        </button>
      </main>
    );
  }

  if (!questions) {
    return (
      <main className="screen center">
        {error ? (
          <>
            <p className="banner">{error}</p>
            <button type="button" className="btn btn-secondary" onClick={() => navigate("/")}>
              Retour à l'accueil
            </button>
          </>
        ) : (
          <p className="loading">Chargement du catalogue…</p>
        )}
      </main>
    );
  }

  const activeCount = questions.length - removedSet.size;
  const shown = filtered.slice(0, visibleCount);
  const avgDurationMs = stats.gamesFinished > 0 ? stats.totalDurationMs / stats.gamesFinished : 0;
  const avgRounds = stats.gamesFinished > 0 ? (stats.totalRounds / stats.gamesFinished).toFixed(1) : "—";
  const bucketItems = [
    { key: "under2m", label: "< 2 min", count: stats.buckets.under2m },
    { key: "from2to10m", label: "2 – 10 min", count: stats.buckets.from2to10m },
    { key: "from10to30m", label: "10 – 30 min", count: stats.buckets.from10to30m },
    { key: "over30m", label: "30+ min", count: stats.buckets.over30m },
  ] as const;

  return (
    <main className="screen admin">
      <header className="topbar">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => navigate("/")}>
          <Icon name="back" /> Accueil
        </button>
        <button type="button" className="btn btn-secondary btn-small" onClick={exportJson}>
          Exporter JSON
        </button>
      </header>

      <header className="admin-head">
        <div className="brand-lockup">
          <LogoMark size={40} />
          <h1>Catalogue des questions</h1>
        </div>
        <p className="hint">
          <strong>{activeCount}</strong> actives · <strong>{removedSet.size}</strong> supprimée
          {removedSet.size > 1 ? "s" : ""} sur {questions.length}
        </p>
      </header>

      {error && (
        <p className="banner" role="alert">
          {error}
        </p>
      )}

      <section className="block admin-stats" aria-label="Statistiques des parties">
        <div className="admin-stats-head">
          <h2>Activité & durées</h2>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={refreshStats}
            disabled={refreshingStats}
          >
            {refreshingStats ? "Actualisation…" : "Actualiser"}
          </button>
        </div>

        <div className="admin-stats-grid">
          <div className="admin-stat-card">
            <span className="admin-stat-label">Parties lancées</span>
            <strong className="admin-stat-value">{stats.gamesStarted}</strong>
            <span className="admin-stat-sub">{stats.roomsCreated} salles créées</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Parties terminées</span>
            <strong className="admin-stat-value">{stats.gamesFinished}</strong>
            <span className="admin-stat-sub">
              {stats.gamesFinished > 0 ? `moy. ${avgRounds} manches` : "aucune terminée"}
            </span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Durée moyenne</span>
            <strong className="admin-stat-value">
              {stats.gamesFinished > 0 ? formatDuration(avgDurationMs) : "—"}
            </strong>
            <span className="admin-stat-sub">
              {stats.minDurationMs !== null && stats.maxDurationMs !== null
                ? `${formatDuration(stats.minDurationMs)} · ${formatDuration(stats.maxDurationMs)}`
                : "min · max"}
            </span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Temps cumulé</span>
            <strong className="admin-stat-value">
              {stats.totalDurationMs > 0 ? formatDuration(stats.totalDurationMs) : "—"}
            </strong>
            <span className="admin-stat-sub">{stats.totalRounds} manches jouées</span>
          </div>
        </div>

        {stats.gamesFinished > 0 && (
          <>
            <div className="admin-buckets" aria-label="Répartition des durées">
              {bucketItems.map((b) => {
                const pct = Math.round((b.count / stats.gamesFinished) * 100);
                return (
                  <div key={b.key} className="admin-bucket">
                    <div className="admin-bucket-head">
                      <span>{b.label}</span>
                      <strong>
                        {b.count} <span className="hint">({pct}%)</span>
                      </strong>
                    </div>
                    <div className="admin-bucket-track" aria-hidden="true">
                      <div className="admin-bucket-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {stats.recent.length > 0 && (
              <details className="admin-recent">
                <summary>Dernières parties ({stats.recent.length})</summary>
                <ul className="admin-recent-list">
                  {stats.recent.map((g, i) => (
                    <li key={`${g.endedAt}-${i}`} className="admin-recent-item">
                      <span className="hint">{formatEndedAt(g.endedAt)}</span>
                      <strong>{formatDuration(g.durationMs)}</strong>
                      <span className="badge">{g.rounds} manches</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>

      <section className="block admin-filters" aria-label="Filtres">
        <label className="field">
          <span>Rechercher</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Mot, thème ou identifiant…"
          />
        </label>

        <div className="segmented segmented-3" role="tablist" aria-label="Statut">
          {(
            [
              ["active", `Actives (${activeCount})`],
              ["removed", `Supprimées (${removedSet.size})`],
              ["all", `Toutes (${questions.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={statusFilter === key ? "on" : ""}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="field">
          <span>Pack</span>
          <select
            className="admin-select"
            value={packFilter}
            onChange={(e) => setPackFilter(e.target.value as Pack | "all")}
          >
            <option value="all">Tous les packs ({PACKS.length})</option>
            {PACKS.map((p) => (
              <option key={p} value={p}>
                {PACK_LABELS[p].title}
              </option>
            ))}
          </select>
        </label>

        <div className="admin-row-filters">
          <label className="field">
            <span>Catégorie</span>
            <select
              className="admin-select"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as Category | "all")}
            >
              <option value="all">Toutes</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Type</span>
            <select
              className="admin-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as QuestionType | "all")}
            >
              <option value="all">Tous</option>
              <option value="vote">Qui de nous…</option>
              <option value="yesno">Oui / Non</option>
            </select>
          </label>
        </div>

        {removedSet.size > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={busyId === "__all__"}
            onClick={restoreAll}
          >
            Tout restaurer ({removedSet.size})
          </button>
        )}
      </section>

      <section className="block">
        <h2>
          Résultats <span className="count">{filtered.length}</span>
        </h2>

        {shown.length === 0 ? (
          <p className="hint">Aucune question ne correspond à ces filtres.</p>
        ) : (
          <ul className="admin-list">
            {shown.map((q) => {
              const isRemoved = removedSet.has(q.id);
              const pack = q.pack ?? "classique";
              return (
                <li key={q.id} className={`admin-item ${isRemoved ? "is-removed" : ""}`}>
                  <div className="admin-item-body">
                    <div className="admin-item-meta">
                      <span className="badge">{PACK_LABELS[pack].title}</span>
                      <span className="badge">{CATEGORY_LABELS[q.category]}</span>
                      <span className="badge">{q.type === "vote" ? "Vote" : "Oui/Non"}</span>
                      <span className="admin-id">{q.id}</span>
                    </div>
                    <p className="admin-item-text">{q.text}</p>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-small ${isRemoved ? "btn-primary" : "btn-secondary"}`}
                    disabled={busyId === q.id}
                    onClick={() => toggleRemoved(q.id, !isRemoved)}
                  >
                    {isRemoved ? "Restaurer" : "Supprimer"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {filtered.length > shown.length && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setVisibleCount((c) => c + PAGE_STEP)}
          >
            Afficher {Math.min(PAGE_STEP, filtered.length - shown.length)} de plus ({filtered.length - shown.length}{" "}
            restantes)
          </button>
        )}
      </section>
    </main>
  );
}
