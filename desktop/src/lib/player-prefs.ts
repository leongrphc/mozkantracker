import type { StreamVariant, SubtitleTrack } from "./tauri-api";

export type AudioPref = "any" | "sub" | "dub";
export type SubtitleLangPref = "tr" | "en" | "de" | "fr" | "es" | "auto" | "off";
export type SubtitleSize = "sm" | "md" | "lg" | "xl";
export type SubtitleBg = "dark" | "soft" | "transparent";

const AUDIO_KEY = "mozkantracker.desktop.audio_pref";
const SUB_LANG_KEY = "mozkantracker.desktop.sub_lang_pref";
const SUB_SIZE_KEY = "mozkantracker.desktop.sub_size";
const SUB_BG_KEY = "mozkantracker.desktop.sub_bg";
const DISABLED_PROVIDERS_KEY = "mozkantracker.desktop.disabled_providers";
const MINIMIZE_TRAY_KEY = "mozkantracker.desktop.minimize_to_tray";
const HEALTH_KEY = "mozkantracker.desktop.source_health";
const FAIL_TTL_MS = 2 * 60 * 60 * 1000;

export const AUDIO_PREF_OPTIONS: { value: AudioPref; label: string }[] = [
  { value: "any", label: "Otomatik (En İyi Kaynak)" },
  { value: "sub", label: "Orijinal Dil (Altyazılı)" },
  { value: "dub", label: "Türkçe Dublaj" },
];

export const SUBTITLE_LANG_OPTIONS: { value: SubtitleLangPref; label: string }[] = [
  { value: "tr", label: "Türkçe" },
  { value: "en", label: "İngilizce" },
  { value: "de", label: "Almanca" },
  { value: "fr", label: "Fransızca" },
  { value: "es", label: "İspanyolca" },
  { value: "auto", label: "Otomatik (Varsayılan)" },
  { value: "off", label: "Kapalı" },
];

export function getAudioPref(): AudioPref {
  const v = localStorage.getItem(AUDIO_KEY);
  return v === "sub" || v === "dub" ? v : "any";
}

export function setAudioPref(pref: AudioPref) {
  localStorage.setItem(AUDIO_KEY, pref);
}

export function getSubtitleLangPref(): SubtitleLangPref {
  const v = localStorage.getItem(SUB_LANG_KEY);
  if (
    v === "tr" ||
    v === "en" ||
    v === "de" ||
    v === "fr" ||
    v === "es" ||
    v === "auto" ||
    v === "off"
  ) {
    return v;
  }
  return "tr";
}

export function setSubtitleLangPref(pref: SubtitleLangPref) {
  localStorage.setItem(SUB_LANG_KEY, pref);
}

const LANG_MATCHERS: Record<Exclude<SubtitleLangPref, "auto" | "off">, RegExp> = {
  tr: /\btr\b|türk|turk/i,
  en: /\ben\b|eng|ingiliz|english/i,
  de: /\bde\b|ger|deu|almanca|german/i,
  fr: /\bfr\b|fre|fra|fransız|french/i,
  es: /\bes\b|spa|ispanyol|spanish/i,
};

export function pickBestSubtitleIndex(
  subs: SubtitleTrack[],
  pref = getSubtitleLangPref(),
): number {
  if (!subs.length || pref === "off") return -1;

  const isForced = (s: SubtitleTrack) => /forced|zorunlu/i.test(s.label);
  const textOf = (s: SubtitleTrack) => `${s.label} ${s.language}`;

  if (pref !== "auto") {
    const re = LANG_MATCHERS[pref];
    const exact = subs.findIndex((s) => re.test(textOf(s)) && !isForced(s));
    if (exact !== -1) return exact;
    const exactAny = subs.findIndex((s) => re.test(textOf(s)));
    if (exactAny !== -1) return exactAny;
  }

  const trIdx = subs.findIndex((s) => LANG_MATCHERS.tr.test(textOf(s)) && !isForced(s));
  if (trIdx !== -1) return trIdx;

  const nonForced = subs.findIndex((s) => !isForced(s));
  return nonForced !== -1 ? nonForced : 0;
}

export function getSubtitleSize(): SubtitleSize {
  const v = localStorage.getItem(SUB_SIZE_KEY);
  return v === "sm" || v === "md" || v === "lg" || v === "xl" ? v : "md";
}

export function setSubtitleSize(size: SubtitleSize) {
  localStorage.setItem(SUB_SIZE_KEY, size);
}

export const SUBTITLE_FONT_PX: Record<SubtitleSize, number> = {
  sm: 16,
  md: 21,
  lg: 27,
  xl: 34,
};

export function getSubtitleBg(): SubtitleBg {
  const v = localStorage.getItem(SUB_BG_KEY);
  return v === "dark" || v === "soft" || v === "transparent" ? v : "dark";
}

export function setSubtitleBg(bg: SubtitleBg) {
  localStorage.setItem(SUB_BG_KEY, bg);
}

export const SUBTITLE_BG_CLASS: Record<SubtitleBg, string> = {
  dark: "bg-black/80 shadow-lg",
  soft: "bg-black/45 shadow-md",
  transparent: "bg-transparent",
};

export function getDisabledProviders(): string[] {
  try {
    const raw = localStorage.getItem(DISABLED_PROVIDERS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function setDisabledProvidersPref(ids: string[]) {
  localStorage.setItem(DISABLED_PROVIDERS_KEY, JSON.stringify(ids));
}

export function getMinimizeToTray(): boolean {
  return localStorage.getItem(MINIMIZE_TRAY_KEY) === "1";
}

export function setMinimizeToTrayPref(enabled: boolean) {
  localStorage.setItem(MINIMIZE_TRAY_KEY, enabled ? "1" : "0");
}

function healthKey(v: StreamVariant): string {
  try {
    return new URL(v.streamUrl).host + "|" + v.label.split("·")[0].trim().toLowerCase();
  } catch {
    return v.label.toLowerCase();
  }
}

function readHealth(): Record<string, number> {
  try {
    const raw = localStorage.getItem(HEALTH_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    const fresh: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (now - ts < FAIL_TTL_MS) fresh[k] = ts;
    }
    return fresh;
  } catch {
    return {};
  }
}

export function markSourceFailed(v: StreamVariant) {
  const map = readHealth();
  map[healthKey(v)] = Date.now();
  localStorage.setItem(HEALTH_KEY, JSON.stringify(map));
}

export function markSourceWorking(v: StreamVariant) {
  const map = readHealth();
  const k = healthKey(v);
  if (k in map) {
    delete map[k];
    localStorage.setItem(HEALTH_KEY, JSON.stringify(map));
  }
}

function audioScore(v: StreamVariant, pref: AudioPref): number {
  if (pref === "any") return 0;
  const label = v.label.toLocaleLowerCase("tr-TR");
  const isDub = /dublaj|türkçe ses|turkce ses|\btr\s*dub/.test(label);
  const isSub = /altyaz|sub|orijinal/.test(label) || v.subtitles.length > 0;
  if (pref === "dub") return isDub ? 2 : isSub ? 0 : 1;
  return isSub && !isDub ? 2 : isDub ? 0 : 1;
}

export function sortSources(sources: StreamVariant[], pref = getAudioPref()): StreamVariant[] {
  const failed = readHealth();
  return [...sources].sort((a, b) => {
    const aFail = healthKey(a) in failed ? 1 : 0;
    const bFail = healthKey(b) in failed ? 1 : 0;
    if (aFail !== bFail) return aFail - bFail;
    return audioScore(b, pref) - audioScore(a, pref);
  });
}
