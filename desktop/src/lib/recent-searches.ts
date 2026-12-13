import { scopedKey } from "./profiles";

const KEY = "mozkantracker.desktop.recent_searches";
const MAX = 8;

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(scopedKey(KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string): string[] {
  const clean = query.trim();
  if (!clean) return getRecentSearches();
  const next = [clean, ...getRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    MAX,
  );
  localStorage.setItem(scopedKey(KEY), JSON.stringify(next));
  return next;
}

export function removeRecentSearch(query: string): string[] {
  const next = getRecentSearches().filter((x) => x !== query);
  localStorage.setItem(scopedKey(KEY), JSON.stringify(next));
  return next;
}
