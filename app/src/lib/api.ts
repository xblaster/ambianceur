import type { AdminStats, Game, Question } from "@ambianceur/shared";

export async function createRoom(game: Game): Promise<string> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ game }),
  });
  if (!res.ok) throw new Error("create_failed");
  const { code } = (await res.json()) as { code: string };
  return code;
}

export async function roomExists(code: string): Promise<boolean> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
  return res.ok;
}

export interface AdminCatalog {
  questions: Question[];
  removedIds: string[];
  stats?: AdminStats;
}

function adminBase(adminKey: string | null): string {
  return adminKey ? `/api/admin/${encodeURIComponent(adminKey)}` : "/api/admin";
}

export async function fetchAdminQuestions(adminKey: string | null): Promise<AdminCatalog | null> {
  const res = await fetch(`${adminBase(adminKey)}/questions`);
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new Error("admin_fetch_failed");
  return (await res.json()) as AdminCatalog;
}

export async function fetchAdminStats(adminKey: string | null): Promise<AdminStats | null> {
  const res = await fetch(`${adminBase(adminKey)}/stats`);
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new Error("admin_stats_failed");
  const data = (await res.json()) as { stats: AdminStats };
  return data.stats;
}

export async function setAdminQuestionRemoved(adminKey: string | null, id: string, removed: boolean): Promise<string[]> {
  const res = await fetch(`${adminBase(adminKey)}/questions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ removed }),
  });
  if (!res.ok) throw new Error("admin_patch_failed");
  const data = (await res.json()) as { removedIds: string[] };
  return data.removedIds;
}

export async function restoreAllAdminQuestions(adminKey: string | null): Promise<string[]> {
  const res = await fetch(`${adminBase(adminKey)}/questions/restore-all`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("admin_restore_failed");
  const data = (await res.json()) as { removedIds: string[] };
  return data.removedIds;
}
