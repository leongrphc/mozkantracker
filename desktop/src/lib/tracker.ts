import {
  changeViewing, confirmUnmark, markEpisodeEvents, mergeWatchEvents, parseWatchEvents,
  validWatchDate, type WatchEvent,
} from "../../../shared/watch-events";
import {
  BACKUP_VERSION, episodeProgress, mergeItems, mergeLists, mergeWatched, withLatestSeries,
  type CustomList, type PlaybackProgress, type Review,
} from "../../../shared/backup";
export type { CustomList, PlaybackProgress } from "../../../shared/backup";
import type { SyncState } from "../../../shared/sync-merge";
import { useSyncExternalStore } from "react";
import { hapticImpact, hapticNotify } from "./ios";
import { activeProfileId, scopedKey } from "./profiles";
import type { TmdbMediaType } from "./tmdb";

export type WatchStatus = "plan" | "watching" | "done";

export const STATUS_LABEL: Record<WatchStatus, string> = {
  plan: "İzleyeceğim",
  watching: "İzliyorum",
  done: "Bitirdim",
};

export interface TrackedItem extends Review {
  id: number;
  type: TmdbMediaType;
  title: string;
  backdrop?: string | null;
  year?: string;
  poster: string | null;
  rating?: number;
  runtime?: number;
  totalEpisodes?: number;
  status: WatchStatus;
  addedAt: number;
  updatedAt: number;
}

export type WebShow = Omit<TrackedItem, "type"> & { type: "tvm" };

export interface TrackerState {
  watchEvents?: WatchEvent[];
  webShows?: Record<string, WebShow>;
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
    webShows: raw.webShows,
    watched: raw.watched ?? {},
    watchEvents: raw.watchEvents ?? [],
    progress: withLatestSeries(episodeProgress(raw.progress ?? {})),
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
  localStorage.setItem(key, JSON.stringify(next));
  cacheKey = key;
  cache = next;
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

/** Bu sekmedeki her değişiklikte (profil geçişi dahil) çağrılır. */
export const subscribeTracker = subscribe;

export function useTracker(): TrackerState {
  // Profil değiştiğinde güncel anahtarı oku
  void activeProfileId();
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function getTrackerSnapshot(): TrackerState {
  return read();
}

export interface ImportedItem extends TrackedItem {
  /** Every known viewing date; the latest becomes `watchedDate`, the rest viewing history. */
  watchedDates?: string[];
  liked?: boolean;
  /** The source says this title has not been watched. */
  unwatched?: boolean;
}

/**
 * Older versions did not record where a title came from. Their imports left a
 * distinct shape: untouched, with a TMDB rating but none of the details the
 * title page, preview, player or iPhone menu store. In doubt, treat it as the user's.
 */
function looksLikeOldImport(item: TrackedItem) {
  return item.addedAt === item.updatedAt && item.rating !== undefined &&
    item.backdrop === undefined && item.originalTitle === undefined &&
    item.runtime === undefined && item.genres === undefined;
}

/**
 * Add new titles in file order. Existing titles keep what the user entered;
 * the import only fills blanks (rating, note, dates, favourites).
 */
export function mergeImportedItems(items: ImportedItem[]) {
  const current = read();
  const list = { ...current.list };
  const watchEvents = [...(current.watchEvents ?? [])];
  const favorites = new Set(current.customLists.find((l) => l.id === FAVORITES_LIST_ID)?.items);
  const eventKeys = new Set(watchEvents.map((event) => event.itemKey));
  const addedKeys = new Set<string>();
  const updatedKeys = new Set<string>();
  let marked = false;

  for (const { watchedDates, liked, unwatched, ...item } of items) {
    const key = itemKey(item.type, item.id);
    const prev = list[key];
    const dates = [...new Set(watchedDates)].filter((date) => validWatchDate(date)).sort();
    let next: TrackedItem;
    let changed = false;
    if (!prev) {
      next = { ...item, watchedDate: dates.at(-1) };
      addedKeys.add(key);
    } else {
      // Older versions imported watchlists as watched. Undo that only when nothing
      // was touched since and there is no trace of an actual viewing.
      const oldImport = looksLikeOldImport(prev) && !current.progress[key];
      const wronglyDone = unwatched && prev.status === "done" && oldImport &&
        !prev.userRating && !prev.note && !prev.watchedDate && !eventKeys.has(key);
      next = {
        ...prev,
        status: wronglyDone ? "plan" : prev.status === "plan" && item.status === "done" ? "done" : prev.status,
        userRating: prev.userRating ?? item.userRating,
        note: prev.note ?? item.note,
        watchedDate: prev.watchedDate ?? dates.at(-1),
        importedFrom: prev.importedFrom ?? (oldImport ? item.importedFrom : undefined),
      };
      if (next.importedFrom !== prev.importedFrom) marked = true;
      changed = next.status !== prev.status || next.userRating !== prev.userRating ||
        next.note !== prev.note || next.watchedDate !== prev.watchedDate;
      if (changed) next.updatedAt = item.updatedAt;
    }
    for (const date of dates) {
      if (date === next.watchedDate ||
          watchEvents.some((event) => event.itemKey === key && !event.episodeKey && event.watchedDate === date)) continue;
      watchEvents.push({ id: `import:${key}:${date}`, itemKey: key, watchedDate: date, updatedAt: item.updatedAt });
      changed = true;
    }
    if (liked && !favorites.has(key)) {
      favorites.add(key);
      changed = true;
    }
    list[key] = next;
    if (changed && !addedKeys.has(key)) updatedKeys.add(key);
  }

  if (addedKeys.size || updatedKeys.size || marked) {
    write({
      ...current,
      list,
      watchEvents,
      customLists: current.customLists.map((l) => l.id === FAVORITES_LIST_ID ? { ...l, items: [...favorites] } : l),
    });
  }
  return { added: addedKeys.size, updated: updatedKeys.size };
}

/** Deletes every title that came from Letterboxd, with its history, progress and list entries. */
export function resetLetterboxdImport(): number {
  const cur = read();
  const keys = new Set(Object.entries(cur.list).filter(([, item]) => item.importedFrom === "letterboxd").map(([key]) => key));
  if (!keys.size) return 0;
  const keep = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([key]) => !keys.has(key.split(":", 2).join(":"))));
  write({
    ...cur,
    list: keep(cur.list),
    watched: keep(cur.watched),
    progress: keep(cur.progress),
    watchEvents: cur.watchEvents?.filter((event) => !keys.has(event.itemKey)),
    customLists: cur.customLists.map((l) => ({ ...l, items: l.items.filter((key) => !keys.has(key)) })),
  });
  return keys.size;
}

export function setItemStatus(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  status: WatchStatus,
) {
  hapticNotify("success");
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
  hapticImpact("medium");
  const cur = read();
  const k = itemKey(type, id);
  const nextList = { ...cur.list };
  delete nextList[k];
  if (cur.watchEvents?.some((event) => event.itemKey === k) &&
      !window.confirm("Bu yapım izleme geçmişiyle birlikte listenden çıkarılsın mı?")) return;
  write({ ...cur, list: nextList, watchEvents: cur.watchEvents?.filter((event) => event.itemKey !== k) });
}

function episodeStatus(previous: WatchStatus = "plan", watched: boolean): WatchStatus {
  return watched && previous === "plan" ? "watching" : previous;
}

export function saveViewing(
  card: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">, episode: string | undefined, date: string | null, id?: string,
) {
  const state = read();
  try {
    const changes = changeViewing(state, card, episode, date, id);
    write({ ...state, ...changes });
    return true;
  } catch {
    return false;
  }
}

export function toggleEpisodeWatched(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  season: number,
  episode: number,
  forceWatched?: boolean,
) {
  hapticImpact("light");
  const cur = read();
  const k = itemKey(item.type, item.id);
  const ek = epKey(season, episode);
  const existing = cur.watched[k] ?? [];
  const has = existing.includes(ek);
  const shouldWatch = forceWatched !== undefined ? forceWatched : !has;

  const events = cur.watchEvents ?? [];
  if (!shouldWatch && !confirmUnmark(events, k, [ek])) return;
  const nextEps = shouldWatch
    ? has
      ? existing
      : [...existing, ek]
    : existing.filter((e) => e !== ek);

  const now = Date.now();
  const prevItem = cur.list[k];
  const nextStatus = episodeStatus(prevItem?.status, shouldWatch);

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
    watchEvents: markEpisodeEvents(events, k, [ek], existing, shouldWatch),
    watched: { ...cur.watched, [k]: nextEps },
  });
}

export function setSeasonWatched(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  season: number,
  episodeNumbers: number[],
  watched: boolean,
) {
  hapticImpact("medium");
  if (!episodeNumbers.length) return;
  const cur = read();
  const k = itemKey(item.type, item.id);
  const seasonKeys = new Set(episodeNumbers.map((ep) => epKey(season, ep)));
  const existing = cur.watched[k] ?? [];
  const events = cur.watchEvents ?? [];
  if (!watched && !confirmUnmark(events, k, [...seasonKeys])) return;
  const nextEps = watched
    ? Array.from(new Set([...existing, ...seasonKeys]))
    : existing.filter((e) => !seasonKeys.has(e));

  const now = Date.now();
  const prevItem = cur.list[k];
  const nextStatus = episodeStatus(prevItem?.status, watched);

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
    watchEvents: markEpisodeEvents(events, k, [...seasonKeys], existing, watched, true),
    watched: { ...cur.watched, [k]: nextEps },
  });
}

export function setItemReview(
  item: Omit<TrackedItem, "status" | "addedAt" | "updatedAt">,
  userRating?: number,
  note?: string,
  watchedDate?: string,
) {
  const cur = read();
  const k = itemKey(item.type, item.id);
  const prev = cur.list[k];
  const now = Date.now();
  if (watchedDate && !validWatchDate(watchedDate)) return;
  const cleanNote = note?.trim() ? note.trim() : undefined;
  const cleanRating =
    typeof userRating === "number" && userRating >= 1 && userRating <= 10
      ? userRating
      : undefined;
  const cleanDate =
    watchedDate !== undefined
      ? watchedDate.trim() || undefined
      : prev?.watchedDate;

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
        watchedDate: cleanDate,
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
  const value = {
    position: Math.floor(position),
    duration: Number.isFinite(duration) ? Math.max(0, Math.floor(duration)) : 0,
    season, episode, updatedAt: Date.now(),
  };
  const progress = { ...cur.progress, [k]: value };
  if (type === "tv" && season != null && episode != null) {
    progress[`${k}:${epKey(season, episode)}`] = value;
  }
  write({ ...cur, progress });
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
        id: `list_${crypto.randomUUID()}`,
        name: trimmed,
        items: [],
        createdAt: Date.now(),
      },
    ],
  });
}

/** Web'deki kurallarla aynı: 1–60 karakter, aynı adda ikinci liste yok, Favoriler değişmez. */
export function renameCustomList(listId: string, raw: string) {
  const name = raw.trim().normalize("NFC");
  const cur = read();
  if (!name || name.length > 60) throw new Error("Liste adına 1 ile 60 arasında karakter yaz.");
  if (listId === FAVORITES_LIST_ID || !cur.customLists.some((l) => l.id === listId)) {
    throw new Error("Bu listenin adı değiştirilemiyor.");
  }
  if (cur.customLists.some((l) => l.id !== listId && l.name.localeCompare(name, "tr", { sensitivity: "accent" }) === 0)) {
    throw new Error("Bu adı taşıyan bir listen var.");
  }
  write({
    ...cur,
    customLists: cur.customLists.map((l) => (l.id === listId ? { ...l, name } : l)),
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
  hapticImpact("light");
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

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

export function validateBackupPayload(raw: unknown): TrackerState {
  if (!isPlainObject(raw)) {
    throw new Error("Yedek dosyası geçerli bir JSON nesnesi değil.");
  }
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== BACKUP_VERSION) {
    throw new Error("Desteklenmeyen yedek sürümü.");
  }
  if (!isPlainObject(raw.list) || !isPlainObject(raw.watched) ||
      ((raw.version === 2 || raw.version === BACKUP_VERSION) && (!raw.progress || !raw.customLists)) ||
      (raw.version !== BACKUP_VERSION && raw.watchEvents !== undefined)) {
    throw new Error("Yedek dosyası beklenen mozkantracker yapısını içermiyor.");
  }

  const webShows: Record<string, WebShow> = {};
  const cleanList: Record<string, TrackedItem> = {};
  if (raw.list !== undefined) {
    if (!isPlainObject(raw.list)) throw new Error("Yedekteki 'list' alanı bozuk.");
    for (const [k, v] of Object.entries(raw.list)) {
      if (!isPlainObject(v)) throw new Error(`Liste öğesi bozuk: ${k}`);
      if (typeof v.id !== "number" || !Number.isSafeInteger(v.id) || v.id <= 0 || k !== `${v.type}:${v.id}`) {
        throw new Error(`Geçersiz medya kimliği: ${k}`);
      }
      if (v.type !== "movie" && v.type !== "tv" && v.type !== "tvm") {
        throw new Error(`Geçersiz medya türü: ${k}`);
      }
      if (typeof v.title !== "string" || !v.title.trim()) {
        throw new Error(`Eksik başlık: ${k}`);
      }
      if (v.status !== "plan" && v.status !== "watching" && v.status !== "done") {
        throw new Error(`Geçersiz izleme durumu: ${k}`);
      }
      const fields = {
        id: v.id,
        backdrop: typeof v.backdrop === "string" ? v.backdrop : undefined,
        title: v.title,
        originalTitle: typeof v.originalTitle === "string" ? v.originalTitle : undefined,
        year: typeof v.year === "string" ? v.year : undefined,
        poster: typeof v.poster === "string" || v.poster === null ? v.poster : null,
        rating: typeof v.rating === "number" && Number.isFinite(v.rating) ? v.rating : undefined,
        runtime: typeof v.runtime === "number" && Number.isFinite(v.runtime) ? v.runtime : undefined,
        totalEpisodes:
          typeof v.totalEpisodes === "number" && Number.isFinite(v.totalEpisodes)
            ? v.totalEpisodes
            : undefined,
        status: v.status as WatchStatus,
        userRating:
          typeof v.userRating === "number" && Number.isFinite(v.userRating)
            ? v.userRating
            : undefined,
        note: typeof v.note === "string" ? v.note : undefined,
        watchedDate: typeof v.watchedDate === "string" ? v.watchedDate : undefined,
        genres: isStringArray(v.genres) ? v.genres : undefined,
        importedFrom: v.importedFrom === "letterboxd" ? ("letterboxd" as const) : undefined,
        addedAt: typeof v.addedAt === "number" && Number.isFinite(v.addedAt) ? v.addedAt : Date.now(),
        updatedAt:
          typeof v.updatedAt === "number" && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
      };
      if (v.type === "tvm") webShows[k] = { ...fields, type: v.type };
      else cleanList[k] = { ...fields, type: v.type };
    }
  }

  const cleanWatched: Record<string, string[]> = {};
  if (raw.watched !== undefined) {
    if (!isPlainObject(raw.watched)) throw new Error("Yedekteki 'watched' alanı bozuk.");
    for (const [k, v] of Object.entries(raw.watched)) {
      if (!isStringArray(v)) throw new Error(`Bölüm listesi bozuk: ${k}`);
      const key = /^\d+$/.test(k) ? `tv:${k}` : k;
      if (!/^(tv|tvm):[1-9]\d*$/.test(key) || !v.every((ep) => /^s\d+e\d+$/.test(ep))) {
        throw new Error("Geçersiz bölüm anahtarı.");
      }
      cleanWatched[key] = [...new Set([...(cleanWatched[key] ?? []), ...v])];
    }
  }

  const cleanProgress: Record<string, PlaybackProgress> = {};
  if (raw.progress !== undefined) {
    if (!isPlainObject(raw.progress)) throw new Error("Yedekteki 'progress' alanı bozuk.");
    for (const [k, v] of Object.entries(raw.progress)) {
      if (!isPlainObject(v)) throw new Error(`İlerleme kaydı bozuk: ${k}`);
      if (
        typeof v.position !== "number" ||
        !Number.isFinite(v.position) || v.position < 0 ||
        typeof v.duration !== "number" ||
        !Number.isFinite(v.duration) || v.duration < 0 ||
        [v.season, v.episode].some((n) => n !== undefined && (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0))
      ) {
        throw new Error(`Geçersiz oynatma süresi: ${k}`);
      }
      cleanProgress[k] = {
        position: v.position,
        duration: v.duration,
        season: typeof v.season === "number" && Number.isFinite(v.season) ? v.season : undefined,
        episode: typeof v.episode === "number" && Number.isFinite(v.episode) ? v.episode : undefined,
        updatedAt:
          typeof v.updatedAt === "number" && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
      };
    }
  }

  let cleanCustomLists: CustomList[] = defaultLists();
  if (raw.customLists !== undefined) {
    if (!Array.isArray(raw.customLists)) throw new Error("Yedekteki 'customLists' alanı bozuk.");
    const parsedLists: CustomList[] = [];
    for (const entry of raw.customLists) {
      if (!isPlainObject(entry)) throw new Error("Özel liste öğesi bozuk.");
      if (typeof entry.id !== "string" || typeof entry.name !== "string" || !isStringArray(entry.items)) {
        throw new Error("Özel liste alanları eksik veya hatalı.");
      }
      parsedLists.push({
        id: entry.id,
        name: entry.name,
        items: Array.from(new Set(entry.items)),
        createdAt:
          typeof entry.createdAt === "number" && Number.isFinite(entry.createdAt)
            ? entry.createdAt
            : 0,
      });
    }
    cleanCustomLists = normalize({ customLists: parsedLists }).customLists;
  }

  return {
    list: cleanList,
    watchEvents: raw.version === BACKUP_VERSION ? parseWatchEvents(raw.watchEvents) : undefined,
    webShows,
    watched: cleanWatched,
    progress: withLatestSeries(episodeProgress(cleanProgress)),
    customLists: cleanCustomLists,
  };
}

function mergeStates(base: TrackerState, incoming: TrackerState): TrackerState {
  return {
    list: mergeItems(base.list, incoming.list),
    webShows: mergeItems(base.webShows ?? {}, incoming.webShows ?? {}),
    watched: mergeWatched(base.watched, incoming.watched),
    ...((base.watchEvents || incoming.watchEvents) && {
      watchEvents: mergeWatchEvents(base.watchEvents ?? [], incoming.watchEvents ?? []),
    }),
    progress: withLatestSeries(episodeProgress(base.progress, incoming.progress)),
    customLists: mergeLists(base.customLists, incoming.customLists),
  };
}

export function exportTrackerJson(): string {
  const state = read();
  return JSON.stringify({
    version: BACKUP_VERSION, watchEvents: state.watchEvents ?? [],
    list: { ...state.list, ...state.webShows },
    watched: state.watched,
    progress: episodeProgress(state.progress),
    customLists: state.customLists,
  }, null, 2);
}

/** Hesaptaki kopya: web sürümünün TVmaze kayıtları da listenin içindedir. */
export type SyncedTracker = SyncState<TrackedItem | WebShow>;

export function parseSynced(json: string): SyncedTracker {
  const state = validateBackupPayload(JSON.parse(json));
  return {
    list: { ...state.list, ...state.webShows },
    watched: state.watched,
    watchEvents: state.watchEvents ?? [],
    progress: episodeProgress(state.progress),
    customLists: state.customLists,
  };
}

/** Depoda okunabilir bir liste var mı? Yoksa "hepsi silindi" sayılmamalı. */
export function hasStoredTracker(): boolean {
  try {
    return Boolean((JSON.parse(localStorage.getItem(scopedKey(BASE_KEY)) ?? "null") as TrackerState | null)?.list);
  } catch {
    return false;
  }
}

/** Eşitlenen listeyi aktif profile yazar; depo doluysa false. */
export function replaceSynced({ list: all, ...rest }: SyncedTracker): boolean {
  const list: Record<string, TrackedItem> = {};
  const webShows: Record<string, WebShow> = {};
  for (const [key, item] of Object.entries(all)) {
    if (item.type === "tvm") webShows[key] = item;
    else list[key] = item;
  }
  try {
    write(normalize({ ...rest, list, webShows }));
    return true;
  } catch {
    return false;
  }
}

export interface ImportPreview {
  /** Yedekteki yapım sayısı. */
  titles: number;
  /** Bu cihazın listesinde henüz olmayanlar. */
  newTitles: number;
  watchedEpisodes: number;
  customLists: number;
  /** İlk birkaç yeni yapımın adı. */
  sample: string[];
}

/**
 * Bir yedeği listeye dokunmadan okur ve neler getireceğini özetler. Geçersiz
 * yedekte importTrackerJson ile aynı hatayı fırlatır.
 */
export function previewTrackerImport(raw: string): ImportPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Geçersiz JSON formatı.");
  }
  const incoming = validateBackupPayload(parsed);
  const current = read();
  const known = new Set([...Object.keys(current.list), ...Object.keys(current.webShows ?? {})]);
  const all = [...Object.entries(incoming.list), ...Object.entries(incoming.webShows ?? {})];
  const fresh = all.filter(([key]) => !known.has(key));
  return {
    titles: all.length,
    newTitles: fresh.length,
    watchedEpisodes: Object.values(incoming.watched).reduce((sum, eps) => sum + eps.length, 0),
    customLists: incoming.customLists.filter((l) => l.id !== FAVORITES_LIST_ID).length,
    sample: fresh.slice(0, 5).map(([, item]) => item.title),
  };
}

export function importTrackerJson(
  raw: string,
  mode: "replace" | "merge" = "replace",
): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Geçersiz JSON formatı.");
  }
  const incoming = validateBackupPayload(parsed);
  if (mode === "merge") {
    const merged = mergeStates(read(), incoming);
    write(merged);
    return Object.keys(incoming.list).length;
  }
  // A legacy list-only backup has no playback positions or custom lists to restore.
  if (isPlainObject(parsed)) {
    if (!("watchEvents" in parsed)) incoming.watchEvents = read().watchEvents;
    if (!("progress" in parsed)) incoming.progress = read().progress;
    if (!("customLists" in parsed)) incoming.customLists = read().customLists;
  }
  write(incoming);
  return Object.keys(incoming.list).length;
}
