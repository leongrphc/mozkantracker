import { useSyncExternalStore } from "react";
import { activeProfileId, scopedKey } from "./profiles";
import type { TmdbMediaType } from "./tmdb";

export type WatchStatus = "plan" | "watching" | "done";

export const STATUS_LABEL: Record<WatchStatus, string> = {
  plan: "İzleyeceğim",
  watching: "İzliyorum",
  done: "Bitirdim",
};

export interface TrackedItem {
  id: number;
  type: TmdbMediaType;
  title: string;
  originalTitle?: string;
  year?: string;
  poster: string | null;
  rating?: number;
  runtime?: number;
  totalEpisodes?: number;
  status: WatchStatus;
  userRating?: number;
  note?: string;
  addedAt: number;
  updatedAt: number;
}

export interface PlaybackProgress {
  position: number;
  duration: number;
  season?: number;
  episode?: number;
  updatedAt: number;
}

export interface CustomList {
  id: string;
  name: string;
  items: string[];
  createdAt: number;
}

export interface TrackerState {
  list: Record<string, TrackedItem>;
  watched: Record<string, string[]>;
  progress: Record<string, PlaybackProgress>;
  customLists: CustomList[];
}

const BASE_KEY = "mozkantracker:v1";
export const FAVORITES_LIST_ID = "favorites";

function defaultLists(): CustomList[] {
  return [{ id: FAVORITES_LIST_ID, name: "Favorilerim", items: [], createdAt: 0 }];
}

const EMPTY: TrackerState = {
  list: {},
  watched: {},
  progress: {},
  customLists: defaultLists(),
};

let cacheKey = "";
let cache: TrackerState | null = null;
const listeners = new Set<() => void>();

export const itemKey = (type: TmdbMediaType, id: number) => `${type}:${id}`;
export const epKey = (season: number, episode: number) => `s${season}e${episode}`;

function normalize(raw: Partial<TrackerState>): TrackerState {
  const lists = Array.isArray(raw.customLists) && raw.customLists.length > 0
    ? raw.customLists
    : defaultLists();
  const hasFav = lists.some((l) => l.id === FAVORITES_LIST_ID);
  return {
    list: raw.list ?? {},
    watched: raw.watched ?? {},
    progress: raw.progress ?? {},
    customLists: hasFav ? lists : [...defaultLists(), ...lists],
  };
}

function read(): TrackerState {
  const key = scopedKey(BASE_KEY);
  if (cache && cacheKey === key) return cache;
  cacheKey = key;
  try {
    const raw = localStorage.getItem(key);
    cache = normalize(raw ? (JSON.parse(raw) as Partial<TrackerState>) : {});
  } catch {
    cache = { ...EMPTY, customLists: defaultLists() };
  }
  return cache;
}

function write(next: TrackerState) {
  const key = scopedKey(BASE_KEY);
  cacheKey = key;
  cache = next;
  localStorage.setItem(key, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function resetTrackerCache() {
  cache = null;
  cacheKey = "";
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === scopedKey(BASE_KEY)) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTracker(): TrackerState {
  // Profil değiştiğinde güncel anahtarı oku
  void activeProfileId();
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function getTrackerSnapshot(): TrackerState {
  return read();
}

export function setItemStatus(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  status: WatchStatus,
) {
  const cur = read();
  const k = itemKey(item.type, item.id);
  const prev = cur.list[k];
  const now = Date.now();
  write({
    ...cur,
    list: {
      ...cur.list,
      [k]: {
        ...prev,
        ...item,
        status,
        addedAt: prev?.addedAt ?? now,
        updatedAt: now,
      },
    },
  });
}

export function removeTrackedItem(type: TmdbMediaType, id: number) {
  const cur = read();
  const k = itemKey(type, id);
  const nextList = { ...cur.list };
  delete nextList[k];
  write({ ...cur, list: nextList });
}

export function toggleEpisodeWatched(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  season: number,
  episode: number,
  forceWatched?: boolean,
) {
  const cur = read();
  const k = itemKey(item.type, item.id);
  const ek = epKey(season, episode);
  const existing = cur.watched[k] ?? [];
  const has = existing.includes(ek);
  const shouldWatch = forceWatched !== undefined ? forceWatched : !has;

  const nextEps = shouldWatch
    ? has
      ? existing
      : [...existing, ek]
    : existing.filter((e) => e !== ek);

  const now = Date.now();
  const prevItem = cur.list[k];
  const nextStatus: WatchStatus =
    prevItem?.status ?? (shouldWatch ? "watching" : "plan");

  write({
    ...cur,
    list: {
      ...cur.list,
      [k]: {
        ...prevItem,
        ...item,
        status: nextStatus,
        addedAt: prevItem?.addedAt ?? now,
        updatedAt: now,
      },
    },
    watched: {
      ...cur.watched,
      [k]: nextEps,
    },
  });
}

export function setSeasonWatched(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  season: number,
  episodeNumbers: number[],
  watched: boolean,
) {
  if (!episodeNumbers.length) return;
  const cur = read();
  const k = itemKey(item.type, item.id);
  const seasonKeys = new Set(episodeNumbers.map((ep) => epKey(season, ep)));
  const existing = cur.watched[k] ?? [];
  const nextEps = watched
    ? Array.from(new Set([...existing, ...seasonKeys]))
    : existing.filter((e) => !seasonKeys.has(e));

  const now = Date.now();
  const prevItem = cur.list[k];
  const nextStatus: WatchStatus = prevItem?.status ?? (watched ? "watching" : "plan");

  write({
    ...cur,
    list: {
      ...cur.list,
      [k]: {
        ...prevItem,
        ...item,
        status: nextStatus,
        addedAt: prevItem?.addedAt ?? now,
        updatedAt: now,
      },
    },
    watched: {
      ...cur.watched,
      [k]: nextEps,
    },
  });
}

export function setItemReview(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  userRating?: number,
  note?: string,
) {
  const cur = read();
  const k = itemKey(item.type, item.id);
  const prev = cur.list[k];
  const now = Date.now();
  const cleanNote = note?.trim() ? note.trim() : undefined;
  const cleanRating =
    typeof userRating === "number" && userRating >= 1 && userRating <= 10
      ? userRating
      : undefined;

  write({
    ...cur,
    list: {
      ...cur.list,
      [k]: {
        ...prev,
        ...item,
        status: prev?.status ?? "plan",
        userRating: cleanRating,
        note: cleanNote,
        addedAt: prev?.addedAt ?? now,
        updatedAt: now,
      },
    },
  });
}

export function savePlaybackProgress(
  type: TmdbMediaType,
  id: number,
  position: number,
  duration: number,
  season?: number,
  episode?: number,
) {
  if (!Number.isFinite(position) || position < 10) return;
  const cur = read();
  const k = itemKey(type, id);
  write({
    ...cur,
    progress: {
      ...cur.progress,
      [k]: {
        position: Math.floor(position),
        duration: Math.floor(duration || 0),
        season,
        episode,
        updatedAt: Date.now(),
      },
    },
  });
}

export function createCustomList(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  const cur = read();
  write({
    ...cur,
    customLists: [
      ...cur.customLists,
      {
        id: `list_${Date.now().toString(36)}`,
        name: trimmed,
        items: [],
        createdAt: Date.now(),
      },
    ],
  });
}

export function deleteCustomList(listId: string) {
  if (listId === FAVORITES_LIST_ID) return;
  const cur = read();
  write({
    ...cur,
    customLists: cur.customLists.filter((l) => l.id !== listId),
  });
}

export function toggleInCustomList(
  listId: string,
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
) {
  const cur = read();
  const k = itemKey(item.type, item.id);
  const now = Date.now();
  const ensureList = cur.list[k]
    ? cur.list
    : {
        ...cur.list,
        [k]: { ...item, status: "plan" as WatchStatus, addedAt: now, updatedAt: now },
      };

  write({
    ...cur,
    list: ensureList,
    customLists: cur.customLists.map((l) => {
      if (l.id !== listId) return l;
      const exists = l.items.includes(k);
      return {
        ...l,
        items: exists ? l.items.filter((x) => x !== k) : [k, ...l.items],
      };
    }),
  });
}

export function exportTrackerJson(): string {
  return JSON.stringify(read(), null, 2);
}

export function importTrackerJson(raw: string): number {
  const parsed = JSON.parse(raw) as Partial<TrackerState>;
  const normalized = normalize(parsed);
  write(normalized);
  return Object.keys(normalized.list).length;
}
