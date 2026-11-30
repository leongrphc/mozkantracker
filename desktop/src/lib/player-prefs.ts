import type { StreamVariant } from "./tauri-api";

export type AudioPref = "any" | "sub" | "dub";
export type SubtitleSize = "sm" | "md" | "lg" | "xl";

const AUDIO_KEY = "mozkantracker.desktop.audio_pref";
const SUB_SIZE_KEY = "mozkantracker.desktop.sub_size";
const HEALTH_KEY = "mozkantracker.desktop.source_health";
const FAIL_TTL_MS = 2 * 60 * 60 * 1000;

export function getAudioPref(): AudioPref {
  const v = localStorage.getItem(AUDIO_KEY);
  return v === "sub" || v === "dub" ? v : "any";
}

export function setAudioPref(pref: AudioPref) {
  localStorage.setItem(AUDIO_KEY, pref);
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
