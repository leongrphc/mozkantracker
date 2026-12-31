"use client";

import {
  changeViewing, confirmUnmark, markEpisodeEvents, mergeWatchEvents, parseWatchEvents,
  type WatchEvent,
} from "../../shared/watch-events";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { todayInTurkey } from "../../shared/episodes";
import {
  BACKUP_VERSION, episodeProgress, mergeItems, mergeLists, mergeWatched,
  type CustomList, type ProgressMap, type PlaybackProgress, type Review,
} from "../../shared/backup";
import type { MediaKind, PosterCardData } from "@/components/poster-card";

export type Status = "plan" | "watching" | "done";
export type ShowKind = Exclude<MediaKind, "movie">;

export const STATUS_LABEL: Record<Status, string> = {
  plan: "İzleyeceğim",
  watching: "İzliyorum",
  done: "Bitirdim",
};

export type Card = PosterCardData & {
  genres?: string[];
  totalEpisodes?: number;
  /** dakika: film süresi ya da ortalama bölüm süresi */
  runtime?: number;
};

export interface ListItem extends Card, Review {
  status: Status;
  addedAt: number;
  updatedAt: number;
}

export interface TrackerState {
  watchEvents?: WatchEvent[];
  list: Record<string, ListItem>;
  /** "tv:123" | "tvm:45" -> ["s1e1", "s1e2", ...] */
  watched: Record<string, string[]>;
  progress?: ProgressMap;
  customLists?: CustomList[];
}

const KEY = "mozkantracker:v1";
const EMPTY: TrackerState = { list: {}, watched: {} };

export const STORAGE_ERROR_EVENT = "mozkantracker:storage-error";

const cardSchema = z.object({
  id: z.number().int().positive(),
  type: z.enum(["movie", "tv", "tvm"]),
  title: z.string().trim().min(1),
  year: z.string().optional(),
  poster: z.string().nullable().default(null),
  backdrop: z.string().nullable().optional(),
  rating: z.number().optional(),
  totalEpisodes: z.number().optional(),
  runtime: z.number().optional(),
});

const listItemSchema = cardSchema.extend({
  originalTitle: z.string().optional(),
  userRating: z.number().optional(),
  note: z.string().optional(),
  watchedDate: z.string().optional(),
  genres: z.array(z.string()).optional(),
  importedFrom: z.literal("letterboxd").optional().catch(undefined),
  status: z.enum(["plan", "watching", "done"]),
  addedAt: z.number(),
  updatedAt: z.number(),
});

const stateSchema = z.object({
  version: z.union([z.literal(1), z.literal(2), z.literal(BACKUP_VERSION)]).optional(),
  watchEvents: z.unknown().optional(),
  progress: z.record(z.string(), z.object({
    position: z.number().nonnegative(),
    duration: z.number().nonnegative(),
    season: z.number().int().nonnegative().optional(),
    episode: z.number().int().nonnegative().optional(),
    updatedAt: z.number(),
  })).optional(),
  customLists: z.array(z.object({
    id: z.string().min(1),
    name: z.string(),
    items: z.array(z.string()),
    createdAt: z.number(),
  })).optional(),
  list: z.record(z.string(), listItemSchema).refine((items) =>
    Object.entries(items).every(([key, item]) => key === itemKey(item.type, item.id)),
  ),
  watched: z.record(
    z.string().regex(/^(?:(?:tv|tvm):)?[1-9]\d*$/),
    z.array(z.string().regex(/^s\d+e\d+$/)),
  ),
}).refine((data) => (data.version ?? 1) < 2 || (data.progress && data.customLists));

let cache: TrackerState | null = null;
const listeners = new Set<() => void>();

/** Eski sürümde izlenen bölümler sadece TMDB id ile tutuluyordu ("123"). */
export function migrate(watched: Record<string, string[]>) {
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(watched)) {
    const key = k.includes(":") ? k : `tv:${k}`;
    out[key] = [...new Set([...(out[key] ?? []), ...v])];
  }
  return out;
}

export function normalize(parsed: Partial<TrackerState>): TrackerState {
  return {
    list: parsed.list ?? {}, watched: migrate(parsed.watched ?? {}),
    ...(parsed.watchEvents && { watchEvents: parsed.watchEvents }),
    ...(parsed.progress && { progress: episodeProgress(parsed.progress) }),
    ...(parsed.customLists && { customLists: mergeLists(parsed.customLists) }),
  };
}

function legacyProgress(): ProgressMap {
  const result: ProgressMap = {};
  try {
    const old = JSON.parse(localStorage.getItem("mozkantracker:playback:v1") ?? "{}");
    for (const [key, item] of Object.entries(old)) {
      if (!/^(?:movie:[1-9]\d*|(?:tv|tvm):[1-9]\d*:s\d+e\d+)$/.test(key)) continue;
      const { time, duration, updatedAt } = item as Record<string, number>;
      if ([time, duration, updatedAt].every(Number.isFinite)) {
        result[key] = { position: time, duration, updatedAt };
      }
    }
  } catch {
    // An unreadable legacy playback record must not hide the watchlist.
  }
  return episodeProgress(result);
}

function read(): TrackerState {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = normalize(raw ? (JSON.parse(raw) as Partial<TrackerState>) : {});
    cache.progress ??= legacyProgress();
  } catch {
    cache = { list: {}, watched: {} };
  }
  return cache;
}

function write(next: TrackerState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(STORAGE_ERROR_EVENT));
    }
    return false;
  }
  cache = next;
  listeners.forEach((l) => l());
  return true;
}

function onStorage(event: StorageEvent) {
  if (event.storageArea !== localStorage || (event.key !== KEY && event.key !== null)) return;
  cache = null;
  listeners.forEach((listener) => listener());
}

function subscribe(cb: () => void) {
  if (!listeners.size) {
    cache = null;
    window.addEventListener("storage", onStorage);
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export function useTracker(): TrackerState {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export const itemKey = (type: MediaKind, id: number) => `${type}:${id}`;
export const epKey = (season: number, episode: number) => `s${season}e${episode}`;

export function parseEpKey(k: string) {
  const m = /^s(\d+)e(\d+)$/.exec(k);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
}

/* ---------- actions ---------- */

/**
 * Film "Bitirdim" olunca bugünün tarihi yazılır; elle girilmiş tarih ya da
 * izleme kaydı varsa dokunulmaz. Dizide bir şey yazılmaz: bölümlerin kendi
 * tarihi var. Aynı gün vazgeçilirse bugünün tarihi geri alınır.
 */
function movieDate(state: TrackerState, key: string, status: Status) {
  const prev = state.list[key];
  const today = todayInTurkey();
  if (status !== "done") {
    return prev?.status === "done" && prev.watchedDate === today ? undefined : prev?.watchedDate;
  }
  if (prev?.status === "done" || prev?.watchedDate) return prev.watchedDate;
  const logged = state.watchEvents?.some((event) => event.itemKey === key);
  return logged ? undefined : today;
}

export function setStatus(card: Card, status: Status) {
  const s = read();
  const k = itemKey(card.type, card.id);
  const prev = s.list[k];
  const now = Date.now();
  write({
    ...s,
    list: {
      ...s.list,
      [k]: {
        ...prev,
        ...card,
        status,
        ...(card.type === "movie" && { watchedDate: movieDate(s, k, status) }),
        addedAt: prev?.addedAt ?? now,
        updatedAt: now,
      },
    },
  });
}

export function removeItem(type: MediaKind, id: number) {
  const s = read();
  const list = { ...s.list };
  const key = itemKey(type, id);
  delete list[key];
  const customLists = s.customLists?.map((group) => ({
    ...group, items: group.items.filter((item) => item !== key),
  }));
  write({ ...s, list, customLists, watchEvents: s.watchEvents?.filter((event) => event.itemKey !== key) });
}

export function requestRemoval(card: Card) {
  const state = read();
  const key = itemKey(card.type, card.id);
  const item = state.list[key];
  if (!item) return;
  // "Bitirdim" ile bugün kendiliğinden yazılan tarih için ayrıca sorulmaz.
  const dated = item.watchedDate && !(item.type === "movie" && item.watchedDate === todayInTurkey());
  const reviewed = item.note || item.userRating != null || dated;
  const grouped = state.customLists?.some((group) => group.items.includes(key));
  const recorded = state.watchEvents?.some((event) => event.itemKey === key);
  if (reviewed || grouped || recorded) {
    const message = [
      `“${item.title}” ana listenden çıkarılsın mı?`,
      reviewed && "Kaydettiğin puan, not ve izleme tarihi silinecek.",
      recorded && "Bu yapımın izleme geçmişi silinecek.",
      grouped && "Yapım, eklediğin diğer listelerden de çıkarılacak.",
    ].filter(Boolean).join("\n");
    if (!window.confirm(message)) return;
  }
  removeItem(card.type, card.id);
}

export const FAVORITES = "favorites";
const favorites: CustomList = { id: FAVORITES, name: "Favorilerim", items: [], createdAt: 0 };

export function collections(state: TrackerState) {
  const groups = state.customLists ?? [];
  return [groups.find((group) => group.id === FAVORITES) ?? favorites,
    ...groups.filter((group) => group.id !== FAVORITES)];
}

function withCard(state: TrackerState, card: Card) {
  const key = itemKey(card.type, card.id);
  const existing = state.list[key];
  if (existing) {
    if (!card.genres?.length || existing.genres?.length) return state.list;
    return { ...state.list, [key]: { ...existing, genres: card.genres } };
  }
  const now = Date.now();
  const entry: ListItem = { ...card, status: "plan", addedAt: now, updatedAt: now };
  return { ...state.list, [key]: entry };
}

export function toggleCollection(id: string, card: Card) {
  const s = read();
  const key = itemKey(card.type, card.id);
  const groups = collections(s);
  if (!groups.some((group) => group.id === id)) return false;
  const customLists = groups.map((group) => {
    if (group.id !== id) return group;
    const items = group.items.includes(key)
      ? group.items.filter((item) => item !== key) : [key, ...group.items];
    return { ...group, items };
  });
  return write({ ...s, list: withCard(s, card), customLists });
}

export function saveCollection(raw: string, id?: string, card?: Card) {
  const s = read();
  const name = raw.trim().normalize("NFC");
  const groups = collections(s);
  if (!name || name.length > 60) throw new Error("Liste adına 1 ile 60 arasında karakter yaz.");
  if (groups.some((group) => group.id !== id && group.name.localeCompare(name, "tr", { sensitivity: "accent" }) === 0)) {
    throw new Error("Bu adı taşıyan bir listen var.");
  }
  if (id && (id === FAVORITES || !groups.some((group) => group.id === id))) {
    throw new Error("Bu listenin adı değiştirilemiyor.");
  }
  const listId = id ?? `list_${crypto.randomUUID()}`;
  const customLists = id
    ? groups.map((group) => group.id === id ? { ...group, name } : group)
    : [...groups, {
        id: listId, name, createdAt: Date.now(),
        items: card ? [itemKey(card.type, card.id)] : [],
      }];
  if (!write({ ...s, list: card && !id ? withCard(s, card) : s.list, customLists })) {
    throw new Error("Liste kaydedilemedi. Tarayıcı depolamasını kontrol et.");
  }
  return listId;
}

export function deleteCollection(id: string) {
  if (id === FAVORITES) return false;
  const s = read();
  return write({ ...s, customLists: collections(s).filter((group) => group.id !== id) });
}

export function saveReview(card: Card, review: Pick<Review, "userRating" | "note" | "watchedDate">) {
  const s = read();
  const key = itemKey(card.type, card.id);
  const { userRating, watchedDate } = review;
  const note = review.note?.trim() || undefined;
  if (userRating != null && (!Number.isFinite(userRating) || userRating < 1 || userRating > 10)) return false;
  if (watchedDate && (!z.iso.date().safeParse(watchedDate).success || watchedDate > todayInTurkey())) return false;
  if (!s.list[key] && !note && !userRating && !watchedDate) return true;
  const list = withCard(s, card);
  return write({
    ...s,
    list: {
      ...list,
      [key]: { ...list[key], userRating, note, watchedDate, updatedAt: Date.now() },
    },
  });
}

export function saveViewing(
  card: Card, episode: string | undefined, date: string | null, id?: string,
) {
  const state = read();
  try {
    const changes = changeViewing(state, card, episode, date, id);
    return write({ ...state, ...changes });
  } catch {
    return false;
  }
}

export function setEpisodes(card: Card, keys: string[], watched: boolean, bulk = false) {
  if (!keys.length) return;
  const s = read();
  const sk = itemKey(card.type, card.id);
  const events = s.watchEvents ?? [];
  if (!watched && !confirmUnmark(events, sk, keys)) return;
  const current = new Set(s.watched[sk] ?? []);
  for (const k of keys) {
    if (watched) current.add(k);
    else current.delete(k);
  }
  const next: TrackerState = {
    ...s,
    watchEvents: markEpisodeEvents(events, sk, keys, s.watched[sk] ?? [], watched, bulk),
    watched: { ...s.watched, [sk]: [...current] },
  };
  const now = Date.now();
  const prev = next.list[sk];
  if (watched || prev) {
    const status = watched && (!prev || prev.status === "plan") ? "watching" : prev.status;
    next.list = {
      ...next.list,
      [sk]: { ...prev, ...card, status, addedAt: prev?.addedAt ?? now, updatedAt: now },
    };
  }
  write(next);
}

export function exportData() {
  const state = read();
  return JSON.stringify({
    ...state, version: BACKUP_VERSION, watchEvents: state.watchEvents ?? [], progress: episodeProgress(state.progress ?? {}), customLists: state.customLists ?? [],
  }, null, 2);
}

export function getPosition(key: string) {
  return read().progress?.[key];
}

export function savePosition(key: string, value: PlaybackProgress) {
  const state = read();
  write({ ...state, progress: { ...state.progress, [key]: value } });
}

export function parseBackup(json: string): TrackerState {
  const result = stateSchema.safeParse(JSON.parse(json));
  if (!result.success) throw new Error("Geçersiz yedek dosyası");
  const { watchEvents, ...state } = result.data;
  if (state.version !== BACKUP_VERSION && watchEvents !== undefined) throw new Error("Geçersiz yedek sürümü");
  return normalize({ ...state, watchEvents: state.version === BACKUP_VERSION ? parseWatchEvents(watchEvents) : undefined });
}

export function mergeBackup(base: TrackerState, incoming: TrackerState): TrackerState {
  return {
    list: mergeItems(base.list, incoming.list),
    watched: mergeWatched(base.watched, incoming.watched),
    ...((base.watchEvents || incoming.watchEvents) && {
      watchEvents: mergeWatchEvents(base.watchEvents ?? [], incoming.watchEvents ?? []),
    }),
    ...((base.progress || incoming.progress) && {
      progress: episodeProgress(base.progress ?? {}, incoming.progress ?? {}),
    }),
    ...((base.customLists || incoming.customLists) && {
      customLists: mergeLists(base.customLists ?? [], incoming.customLists ?? []),
    }),
  };
}

export function restoreBackup(incoming: TrackerState, mode: "merge" | "replace") {
  const before = read();
  try {
    const after = mode === "merge" ? mergeBackup(before, incoming) : {
      ...incoming,
      watchEvents: incoming.watchEvents ?? before.watchEvents,
      progress: incoming.progress ?? before.progress,
      customLists: incoming.customLists ?? before.customLists,
    };
    return write(after) ? { before, after } : null;
  } catch {
    // A conflicting event ID must not overwrite the current list.
    return null;
  }
}

export function undoRestore(restore: { before: TrackerState; after: TrackerState }) {
  return read() === restore.after && write(restore.before);
}

/* ---------- hesap eşitlemesi (lib/account-sync.ts) ---------- */

export type SyncedState = Required<TrackerState>;

/** Yedek biçimindeki metni okur; boş kalan bölümler boş koleksiyon olur. */
export function parseSynced(json: string): SyncedState {
  const { list, watched, watchEvents = [], progress = {}, customLists = [] } = parseBackup(json);
  return { list, watched, watchEvents, progress, customLists };
}

/** Depoda okunabilir bir liste var mı? Yoksa "hepsi silindi" sayılmamalı. */
export function hasStoredTracker() {
  try {
    const raw = localStorage.getItem(KEY);
    return Boolean(raw && JSON.parse(raw)?.list);
  } catch {
    return false;
  }
}

export const trackerSnapshot = read;
export const subscribeTracker = subscribe;
export const replaceTracker = write;
