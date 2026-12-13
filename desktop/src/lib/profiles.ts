import { useSyncExternalStore } from "react";

export interface Profile {
  id: string;
  name: string;
  color: string;
}

interface ProfileStore {
  activeId: string;
  profiles: Profile[];
}

const KEY = "mozkantracker.desktop.profiles.v1";
const COLORS = ["#f2b544", "#7cc58a", "#e06c65", "#6ea8fe", "#c084fc", "#f472b6"];

const DEFAULT_STORE: ProfileStore = {
  activeId: "default",
  profiles: [{ id: "default", name: "Ana Profil", color: COLORS[0] }],
};

let cache: ProfileStore | null = null;
const listeners = new Set<() => void>();

function read(): ProfileStore {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      cache = DEFAULT_STORE;
      return cache;
    }
    const parsed = JSON.parse(raw) as ProfileStore;
    if (!parsed.profiles?.length) {
      cache = DEFAULT_STORE;
      return cache;
    }
    cache = parsed;
    return cache;
  } catch {
    cache = DEFAULT_STORE;
    return cache;
  }
}

function write(next: ProfileStore) {
  localStorage.setItem(KEY, JSON.stringify(next));
  cache = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useProfiles() {
  const store = useSyncExternalStore(subscribe, read, () => DEFAULT_STORE);
  const active = store.profiles.find((p) => p.id === store.activeId) ?? store.profiles[0];
  return { ...store, active };
}

export function activeProfileId(): string {
  return read().activeId;
}

export function scopedKey(base: string): string {
  const id = activeProfileId();
  return id === "default" ? base : `${base}::${id}`;
}

export async function readProfileFile(file: File) {
  const id = activeProfileId();
  const text = await file.text();
  if (id !== activeProfileId()) throw new Error("Profil değiştiği için aktarım iptal edildi.");
  return text;
}

export function switchProfile(id: string) {
  const cur = read();
  if (!cur.profiles.some((p) => p.id === id)) return;
  write({ ...cur, activeId: id });
}

export function addProfile(name: string): Profile {
  const cur = read();
  const profile: Profile = {
    id: `p_${crypto.randomUUID()}`,
    name: name.trim() || "Yeni Profil",
    color: COLORS[cur.profiles.length % COLORS.length],
  };
  write({
    activeId: profile.id,
    profiles: [...cur.profiles, profile],
  });
  return profile;
}

export function removeProfile(id: string) {
  const cur = read();
  if (id === "default" || cur.profiles.length <= 1) return;
  const profiles = cur.profiles.filter((p) => p.id !== id);
  write({
    activeId: cur.activeId === id ? profiles[0].id : cur.activeId,
    profiles,
  });
}
