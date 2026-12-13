"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import type { MediaKind, PosterCardData } from "@/components/poster-card";

export type Status = "plan" | "watching" | "done";
export type ShowKind = Exclude<MediaKind, "movie">;

export const STATUS_LABEL: Record<Status, string> = {
  plan: "İzleyeceğim",
  watching: "İzliyorum",
  done: "Bitirdim",
};

export type Card = PosterCardData & {
  totalEpisodes?: number;
  /** dakika: film süresi ya da ortalama bölüm süresi */
  runtime?: number;
};

export interface ListItem extends Card {
  status: Status;
  addedAt: number;
  updatedAt: number;
}

export interface TrackerState {
  list: Record<string, ListItem>;
  /** "tv:123" | "tvm:45" -> ["s1e1", "s1e2", ...] */
  watched: Record<string, string[]>;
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
  status: z.enum(["plan", "watching", "done"]),
  addedAt: z.number(),
  updatedAt: z.number(),
});

const stateSchema = z.object({
  version: z.literal(1).optional(),
  list: z.record(z.string(), listItemSchema).refine((items) =>
    Object.entries(items).every(([key, item]) => key === itemKey(item.type, item.id)),
  ),
  watched: z.record(
    z.string().regex(/^(?:(?:tv|tvm):)?[1-9]\d*$/),
    z.array(z.string().regex(/^s\d+e\d+$/)),
  ),
});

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
  return { list: parsed.list ?? {}, watched: migrate(parsed.watched ?? {}) };
}

function read(): TrackerState {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = normalize(raw ? (JSON.parse(raw) as Partial<TrackerState>) : {});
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

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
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
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export const itemKey = (type: MediaKind, id: number) => `${type}:${id}`;
export const epKey = (season: number, episode: number) => `s${season}e${episode}`;

export function parseEpKey(k: string) {
  const m = /^s(\d+)e(\d+)$/.exec(k);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
}

/* ---------- actions ---------- */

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
        addedAt: prev?.addedAt ?? now,
        updatedAt: now,
      },
    },
  });
}

export function removeItem(type: MediaKind, id: number) {
  const s = read();
  const list = { ...s.list };
  delete list[itemKey(type, id)];
  write({ ...s, list });
}

export function setEpisodes(card: Card, keys: string[], watched: boolean) {
  const s = read();
  const sk = itemKey(card.type, card.id);
  const current = new Set(s.watched[sk] ?? []);
  for (const k of keys) {
    if (watched) current.add(k);
    else current.delete(k);
  }
  const next: TrackerState = {
    ...s,
    watched: { ...s.watched, [sk]: [...current] },
  };
  const now = Date.now();
  const prev = next.list[sk];
  if (watched && !prev) {
    // bölüm işaretlenince diziyi otomatik "İzliyorum"a al
    next.list = {
      ...next.list,
      [sk]: { ...card, status: "watching", addedAt: now, updatedAt: now },
    };
  } else if (prev) {
    // son hareket tarihi "Devam et" sıralaması için güncellenir
    next.list = {
      ...next.list,
      [sk]: { ...prev, ...card, status: prev.status, updatedAt: now },
    };
  }
  write(next);
}

export function exportData() {
  return JSON.stringify({ version: 1, ...read() }, null, 2);
}

export function parseBackup(json: string): TrackerState {
  const result = stateSchema.safeParse(JSON.parse(json));
  if (!result.success) throw new Error("Geçersiz yedek dosyası");
  return normalize(result.data);
}

export function mergeBackup(base: TrackerState, incoming: TrackerState): TrackerState {
  const list = { ...base.list };
  const watched = { ...base.watched };
  for (const [key, item] of Object.entries(incoming.list)) {
    if (!list[key] || item.updatedAt > list[key].updatedAt) list[key] = item;
  }
  for (const [key, episodes] of Object.entries(incoming.watched)) {
    watched[key] = [...new Set([...(watched[key] ?? []), ...episodes])];
  }
  return { list, watched };
}

export function restoreBackup(incoming: TrackerState, mode: "merge" | "replace") {
  const before = read();
  const after = mode === "merge" ? mergeBackup(before, incoming) : incoming;
  return write(after) ? { before, after } : null;
}

export function undoRestore(restore: { before: TrackerState; after: TrackerState }) {
  return read() === restore.after && write(restore.before);
}
