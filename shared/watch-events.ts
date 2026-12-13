import { todayInTurkey } from "./episodes";

export interface WatchEvent {
  id: string;
  itemKey: string;
  episodeKey?: string;
  watchedDate: string;
  updatedAt: number;
}

export function validWatchDate(date: string, today = todayInTurkey()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function validTarget(key: string, episode?: string) {
  return /^(movie|tv|tvm):[1-9]\d*$/.test(key) &&
    (episode === undefined || (!key.startsWith("movie:") && /^s\d+e\d+$/.test(episode)));
}

export function mergeWatchEvents(...groups: WatchEvent[][]) {
  const merged = new Map<string, WatchEvent>();
  for (const group of groups) {
    for (const event of group) {
      const prev = merged.get(event.id);
      if (prev && (prev.itemKey !== event.itemKey || prev.episodeKey !== event.episodeKey)) {
        throw new Error("Çakışan izleme kimliği");
      }
      if (!prev || event.updatedAt > prev.updatedAt) merged.set(event.id, event);
    }
  }
  return [...merged.values()];
}

export function parseWatchEvents(raw: unknown): WatchEvent[] {
  if (!Array.isArray(raw)) throw new Error("İzleme geçmişi eksik");
  const today = todayInTurkey();
  return mergeWatchEvents(raw.map((entry) => {
    if (!entry || typeof entry.id !== "string" || !entry.id.trim() ||
        typeof entry.itemKey !== "string" ||
        (entry.episodeKey !== undefined && typeof entry.episodeKey !== "string") ||
        !validTarget(entry.itemKey, entry.episodeKey) ||
        typeof entry.watchedDate !== "string" || !validWatchDate(entry.watchedDate, today) ||
        !Number.isFinite(entry.updatedAt)) throw new Error("Geçersiz izleme kaydı");
    const { id, itemKey, episodeKey, watchedDate, updatedAt } = entry;
    return { id, itemKey, episodeKey, watchedDate, updatedAt };
  }));
}

// A repeated explicit save is a new viewing, even on the same day.
// Editing or deleting always targets exactly one existing event.
export function changeWatchEvents(
  events: WatchEvent[], itemKey: string, episodeKey: string | undefined,
  watchedDate: string | null, id?: string,
) {
  if (!validTarget(itemKey, episodeKey) || (watchedDate !== null && !validWatchDate(watchedDate))) {
    throw new Error("Geçersiz izleme tarihi veya bölüm");
  }
  if (id) {
    const old = events.find((event) => event.id === id);
    if (!old || old.itemKey !== itemKey || old.episodeKey !== episodeKey) {
      throw new Error("İzleme kaydı bulunamadı");
    }
    if (!watchedDate) return events.filter((event) => event.id !== id);
    return events.map((event) => event.id === id
      ? { ...event, watchedDate, updatedAt: Math.max(Date.now(), event.updatedAt + 1) } : event);
  }
  if (!watchedDate) throw new Error("İzleme tarihi gerekli");
  return [...events, { id: crypto.randomUUID(), itemKey, episodeKey, watchedDate, updatedAt: Date.now() }];
}

export function markEpisodeEvents(
  events: WatchEvent[], itemKey: string, keys: string[], previous: string[], watched: boolean,
  bulk = false,
) {
  const targets = new Set(keys);
  if (!watched) return events.filter((event) =>
    event.itemKey !== itemKey || !event.episodeKey || !targets.has(event.episodeKey));
  // A whole season may have been watched over many months. Don't invent dates.
  if (bulk || keys.length !== 1 || previous.includes(keys[0]) ||
      events.some((event) => event.itemKey === itemKey && event.episodeKey === keys[0])) return events;
  return changeWatchEvents(events, itemKey, keys[0], todayInTurkey());
}

interface TrackedFields {
  status: "plan" | "watching" | "done";
  addedAt: number;
  updatedAt: number;
}

export function changeViewing<T extends { type: string; id: number }>(
  state: {
    list: Record<string, T & TrackedFields>;
    watched: Record<string, string[]>;
    watchEvents?: WatchEvent[];
  },
  card: T, episode: string | undefined, date: string | null, id?: string,
) {
  const key = `${card.type}:${card.id}`;
  const prev = state.list[key];
  const watchEvents = changeWatchEvents(state.watchEvents ?? [], key, episode, date, id);
  // Editing a date should not undo a later manual change to status or progress.
  if (id) return { watchEvents, list: state.list, watched: state.watched };
  const seen = new Set(state.watched[key] ?? []);
  if (episode) seen.add(episode);
  const now = Date.now();
  const status: TrackedFields["status"] = prev?.status && prev.status !== "plan" ? prev.status
    : card.type === "movie" ? "done" : "watching";
  return {
    watchEvents,
    watched: episode ? { ...state.watched, [key]: [...seen] } : state.watched,
    list: {
      ...state.list,
      [key]: { ...card, ...prev, status, addedAt: prev?.addedAt ?? now, updatedAt: now },
    },
  };
}

export function logFor(events: WatchEvent[] = [], key: string, episode?: string) {
  return events.filter((event) => event.itemKey === key && event.episodeKey === episode)
    .sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
}

export function episodeLabel(key: string) {
  return key.replace(/^s(\d+)e(\d+)$/, "S$1 B$2");
}

export function confirmUnmark(events: WatchEvent[], itemKey: string, keys: string[]) {
  const targets = new Set(keys);
  const matches = events.filter((event) =>
    event.itemKey === itemKey && event.episodeKey && targets.has(event.episodeKey));
  return !matches.length || typeof window === "undefined" ||
    window.confirm(`İzlendi işaretiyle birlikte ${matches.length} izleme kaydı silinecek. Devam edilsin mi?`);
}
