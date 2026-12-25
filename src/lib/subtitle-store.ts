"use client";

import { useSyncExternalStore } from "react";
import { NO_SYNC, type SubtitleSync } from "../../shared/subtitle-sync";

export const SUBTITLE_LANGUAGES = [
  ["tr", "Türkçe"],
  ["en", "İngilizce"],
  ["de", "Almanca"],
  ["fr", "Fransızca"],
  ["es", "İspanyolca"],
] as const;

export const SUBTITLE_SIZES = { sm: 2.2, md: 2.9, lg: 3.7, xl: 4.6 } as const;
export const SUBTITLE_COLORS = { white: "#ffffff", yellow: "#ffe14d", cyan: "#7be9ff" } as const;
export const SUBTITLE_BACKGROUNDS = {
  none: "transparent",
  soft: "rgb(0 0 0 / 0.45)",
  dark: "rgb(0 0 0 / 0.8)",
} as const;
export const SUBTITLE_POSITIONS = { low: "9%", mid: "18%", high: "78%" } as const;

export interface SubtitlePrefs {
  enabled: boolean;
  lang: string;
  size: keyof typeof SUBTITLE_SIZES;
  color: keyof typeof SUBTITLE_COLORS;
  background: keyof typeof SUBTITLE_BACKGROUNDS;
  position: keyof typeof SUBTITLE_POSITIONS;
}

const PREFS_KEY = "mozkantracker:subtitle-prefs:v1";
const SYNC_KEY = "mozkantracker:subtitle-sync:v1";
const MAX_SAVED = 200;

const DEFAULT_PREFS: SubtitlePrefs = {
  enabled: false,
  lang: "tr",
  size: "md",
  color: "white",
  background: "soft",
  position: "low",
};

interface Saved {
  offset?: number;
  scale?: number;
  choice?: string;
  at: number;
}

function load(key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Depolama kapalı veya dolu: ayar yalnızca bu sayfada geçerli kalır. */
  }
}

function parsePrefs(raw: Record<string, unknown>): SubtitlePrefs {
  const pick = <K extends string>(value: unknown, options: Record<K, unknown>, fallback: K) =>
    typeof value === "string" && Object.hasOwn(options, value) ? (value as K) : fallback;
  return {
    enabled: raw.enabled === true,
    lang: SUBTITLE_LANGUAGES.some(([code]) => code === raw.lang) ? (raw.lang as string) : DEFAULT_PREFS.lang,
    size: pick(raw.size, SUBTITLE_SIZES, DEFAULT_PREFS.size),
    color: pick(raw.color, SUBTITLE_COLORS, DEFAULT_PREFS.color),
    background: pick(raw.background, SUBTITLE_BACKGROUNDS, DEFAULT_PREFS.background),
    position: pick(raw.position, SUBTITLE_POSITIONS, DEFAULT_PREFS.position),
  };
}

let prefs: SubtitlePrefs | null = null;
let saved: Record<string, Saved> | null = null;
/** Dokunma çapası yalnızca bu oturumda anlamlı; diske yazılmaz. */
const syncs = new Map<string, SubtitleSync>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const emit = () => listeners.forEach((listener) => listener());

export function readSubtitlePrefs() {
  return (prefs ??= parsePrefs(load(PREFS_KEY)));
}

export function setSubtitlePrefs(patch: Partial<SubtitlePrefs>) {
  prefs = { ...readSubtitlePrefs(), ...patch };
  store(PREFS_KEY, prefs);
  emit();
}

export function useSubtitlePrefs() {
  return useSyncExternalStore(subscribe, readSubtitlePrefs, () => DEFAULT_PREFS);
}

const readSaved = () => (saved ??= load(SYNC_KEY) as Record<string, Saved>);

function save(key: string, value: Omit<Saved, "at">) {
  const entries = Object.entries({ ...readSaved(), [key]: { ...value, at: Date.now() } });
  saved = Object.fromEntries(entries.sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SAVED));
  store(SYNC_KEY, saved);
}

export function readSync(key: string): SubtitleSync {
  const known = syncs.get(key);
  if (known) return known;
  const entry = readSaved()[key];
  const sync =
    typeof entry?.offset === "number" && Number.isFinite(entry.offset)
      ? { offset: entry.offset, scale: typeof entry.scale === "number" && entry.scale > 0 ? entry.scale : 1 }
      : NO_SYNC;
  syncs.set(key, sync);
  return sync;
}

export function writeSync(key: string, sync: SubtitleSync) {
  syncs.set(key, sync);
  save(key, { offset: sync.offset, scale: sync.scale });
  emit();
}

export function useSync(key: string) {
  return useSyncExternalStore(subscribe, () => readSync(key), () => NO_SYNC);
}

/** Bu yapım için son seçilen altyazı dosyası. */
export const readChoice = (key: string) => readSaved()[`choice|${key}`]?.choice;
export const writeChoice = (key: string, choice: string) => save(`choice|${key}`, { choice });
