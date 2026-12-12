import { useSyncExternalStore } from "react";

export type AppTheme = "cinema" | "gold" | "amoled" | "crimson" | "nord";
export type CardDensity = "relaxed" | "compact";
/** Arayüz tasarımı: "cinema" üst menü + yatay raflar, "classic" yan menü + ızgara (orijinal). */
export type AppDesign = "cinema" | "classic";

export interface DesignOption {
  id: AppDesign;
  label: string;
  hint: string;
}

export const DESIGN_OPTIONS: DesignOption[] = [
  { id: "cinema", label: "Sinema", hint: "Üst menü, tam ekran vitrin, yatay raflar" },
  { id: "classic", label: "Klasik", hint: "Yan menü ve afiş ızgaraları (orijinal)" },
];

export interface ThemeOption {
  id: AppTheme;
  label: string;
  swatch: [string, string, string];
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: "cinema", label: "Sinema (Varsayılan)", swatch: ["#141414", "#181818", "#e50914"] },
  { id: "gold", label: "Koyu Altın", swatch: ["#0d0c0b", "#171512", "#f2b544"] },
  { id: "amoled", label: "AMOLED Saf Siyah", swatch: ["#000000", "#0b0b0c", "#f2b544"] },
  { id: "crimson", label: "Sinema Kırmızısı", swatch: ["#0c090a", "#171113", "#e50914"] },
  { id: "nord", label: "Nord Gece Mavisi", swatch: ["#11161f", "#18202c", "#88c0d0"] },
];

const THEME_KEY = "mozkantracker.desktop.theme";
const DENSITY_KEY = "mozkantracker.desktop.card_density";
const DESIGN_KEY = "mozkantracker.desktop.design";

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
    return v === "gold" || v === "amoled" || v === "crimson" || v === "nord" ? v : "cinema";
  } catch {
    return "cinema";
  }
}

export function getCardDensity(): CardDensity {
  try {
    return localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "relaxed";
  } catch {
    return "relaxed";
  }
}

export function getAppDesign(): AppDesign {
  try {
    return localStorage.getItem(DESIGN_KEY) === "classic" ? "classic" : "cinema";
  } catch {
    return "cinema";
  }
}

export function applyAppearance(
  theme = getAppTheme(),
  density = getCardDensity(),
  design = getAppDesign(),
) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.density = density;
  document.documentElement.dataset.design = design;
}

/**
 * Tasarımı değiştirir. Her tasarımın kendi varsayılan renk teması vardır:
 * Sinema ↔ "cinema", Klasik ↔ "gold". Kullanıcı başka bir tema seçmişse dokunulmaz.
 */
export function setAppDesign(design: AppDesign) {
  localStorage.setItem(DESIGN_KEY, design);
  const theme = getAppTheme();
  if (design === "classic" && theme === "cinema") localStorage.setItem(THEME_KEY, "gold");
  if (design === "cinema" && theme === "gold") localStorage.setItem(THEME_KEY, "cinema");
  applyAppearance();
  notify();
}

export function setAppTheme(theme: AppTheme) {
  localStorage.setItem(THEME_KEY, theme);
  applyAppearance(theme, getCardDensity(), getAppDesign());
  notify();
}

export function setCardDensity(density: CardDensity) {
  localStorage.setItem(DENSITY_KEY, density);
  applyAppearance(getAppTheme(), density, getAppDesign());
  notify();
}

export function useAppTheme(): AppTheme {
  return useSyncExternalStore(subscribe, getAppTheme, () => "cinema");
}

export function useAppDesign(): AppDesign {
  return useSyncExternalStore(subscribe, getAppDesign, () => "cinema");
}

export function useCardDensity(): CardDensity {
  return useSyncExternalStore(subscribe, getCardDensity, () => "relaxed");
}

export function mediaGridClass(density: CardDensity): string {
  return density === "compact"
    ? "grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-5 md:grid-cols-8"
    : "grid grid-cols-2 gap-x-2.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6";
}
