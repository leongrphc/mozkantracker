import { useSyncExternalStore } from "react";

export type AppTheme = "gold" | "amoled" | "crimson" | "nord";
export type CardDensity = "relaxed" | "compact";

export interface ThemeOption {
  id: AppTheme;
  label: string;
  swatch: [string, string, string];
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: "gold", label: "Koyu Altın", swatch: ["#0d0c0b", "#171512", "#f2b544"] },
  { id: "amoled", label: "AMOLED Saf Siyah", swatch: ["#000000", "#0b0b0c", "#f2b544"] },
  { id: "crimson", label: "Sinema Kırmızısı", swatch: ["#0c090a", "#171113", "#e50914"] },
  { id: "nord", label: "Nord Gece Mavisi", swatch: ["#11161f", "#18202c", "#88c0d0"] },
];

const THEME_KEY = "mozkantracker.desktop.theme";
const DENSITY_KEY = "mozkantracker.desktop.card_density";

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getAppTheme(): AppTheme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "amoled" || v === "crimson" || v === "nord" ? v : "gold";
  } catch {
    return "gold";
  }
}

export function getCardDensity(): CardDensity {
  try {
    return localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "relaxed";
  } catch {
    return "relaxed";
  }
}

export function applyAppearance(theme = getAppTheme(), density = getCardDensity()) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.density = density;
}

export function setAppTheme(theme: AppTheme) {
  localStorage.setItem(THEME_KEY, theme);
  applyAppearance(theme, getCardDensity());
  notify();
}

export function setCardDensity(density: CardDensity) {
  localStorage.setItem(DENSITY_KEY, density);
  applyAppearance(getAppTheme(), density);
  notify();
}

export function useAppTheme(): AppTheme {
  return useSyncExternalStore(subscribe, getAppTheme, () => "gold");
}

export function useCardDensity(): CardDensity {
  return useSyncExternalStore(subscribe, getCardDensity, () => "relaxed");
}

export function mediaGridClass(density: CardDensity): string {
  return density === "compact"
    ? "grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-8"
    : "grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6";
}
