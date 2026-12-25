import type { SubtitleSync } from "../../../shared/subtitle-sync";
import type { StreamVariant, SubtitleTrack } from "./tauri-api";

export type AudioPref = "any" | "sub" | "dub";
export type SubtitleLangPref = "tr" | "en" | "de" | "fr" | "es" | "auto" | "off";
export type SubtitleSize = "sm" | "md" | "lg" | "xl";
export type SubtitleBg = "dark" | "soft" | "transparent";
export type SubtitleColor = "white" | "yellow" | "cyan";
export type SubtitlePos = "low" | "mid" | "high";
export type SubtitleOutline = "normal" | "heavy";
export type VideoFitMode = "contain" | "cover" | "zoom";
export type PlaybackProfile = "orig_tr" | "tr_dub" | "orig_en" | "dual_tr_en" | "custom";

export interface MediaLangMemory {
  audioPref?: AudioPref;
  subLang?: SubtitleLangPref;
  secondarySubLang?: SubtitleLangPref;
}

const AUDIO_KEY = "mozkantracker.desktop.audio_pref";
const SUB_LANG_KEY = "mozkantracker.desktop.sub_lang_pref";
const SECONDARY_SUB_KEY = "mozkantracker.desktop.secondary_sub_lang";
const SUB_SIZE_KEY = "mozkantracker.desktop.sub_size";
const SUB_BG_KEY = "mozkantracker.desktop.sub_bg";
const SUB_COLOR_KEY = "mozkantracker.desktop.sub_color";
const SUB_POS_KEY = "mozkantracker.desktop.sub_pos";
const SUB_OUTLINE_KEY = "mozkantracker.desktop.sub_outline";
const MEDIA_MEM_KEY = "mozkantracker.desktop.media_lang_memory";
const DISABLED_PROVIDERS_KEY = "mozkantracker.desktop.disabled_providers";
const MINIMIZE_TRAY_KEY = "mozkantracker.desktop.minimize_to_tray";
const VIDEO_FIT_KEY = "mozkantracker.desktop.video_fit";
const AUDIO_BOOST_KEY = "mozkantracker.desktop.audio_boost";
const NIGHT_MODE_KEY = "mozkantracker.desktop.night_mode";
const SPOILER_GUARD_KEY = "mozkantracker.desktop.spoiler_guard";
const DISCORD_RPC_KEY = "mozkantracker.desktop.discord_rpc";
const DISCORD_CLIENT_ID_KEY = "mozkantracker.desktop.discord_client_id";
export const DEFAULT_DISCORD_CLIENT_ID = "1312841264004268122";
const HEALTH_KEY = "mozkantracker.desktop.source_health";
const FAIL_TTL_MS = 2 * 60 * 60 * 1000;

export const PLAYBACK_PROFILE_OPTIONS: {
  id: Exclude<PlaybackProfile, "custom">;
  label: string;
}[] = [
  { id: "orig_tr", label: "Orijinal + TR Altyazı" },
  { id: "tr_dub", label: "Türkçe Dublaj" },
  { id: "orig_en", label: "Orijinal + EN Altyazı" },
  { id: "dual_tr_en", label: "Çift Altyazı (TR + EN)" },
];

export const AUDIO_PREF_OPTIONS: { value: AudioPref; label: string }[] = [
  { value: "sub", label: "Orijinal Dil (Altyazılı)" },
  { value: "dub", label: "Türkçe Dublaj" },
  { value: "any", label: "Otomatik (En İyi Kaynak)" },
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
  return v === "any" || v === "dub" ? v : "sub";
}

export function setAudioPref(pref: AudioPref) {
  localStorage.setItem(AUDIO_KEY, pref);
}

function parseSubLang(v: string | null, fallback: SubtitleLangPref): SubtitleLangPref {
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
  return fallback;
}

export function getSubtitleLangPref(): SubtitleLangPref {
  return parseSubLang(localStorage.getItem(SUB_LANG_KEY), "tr");
}

export function setSubtitleLangPref(pref: SubtitleLangPref) {
  localStorage.setItem(SUB_LANG_KEY, pref);
}

export function getSecondarySubLangPref(): SubtitleLangPref {
  return parseSubLang(localStorage.getItem(SECONDARY_SUB_KEY), "off");
}

export function setSecondarySubLangPref(pref: SubtitleLangPref) {
  localStorage.setItem(SECONDARY_SUB_KEY, pref);
}

export function getPlaybackProfile(): PlaybackProfile {
  const audio = getAudioPref();
  const sub = getSubtitleLangPref();
  const sec = getSecondarySubLangPref();
  if (audio === "sub" && sub === "tr" && sec === "off") return "orig_tr";
  if (audio === "dub" && sub === "off" && sec === "off") return "tr_dub";
  if (audio === "sub" && sub === "en" && sec === "off") return "orig_en";
  if (audio === "sub" && sub === "tr" && sec === "en") return "dual_tr_en";
  return "custom";
}

export function applyPlaybackProfile(profile: Exclude<PlaybackProfile, "custom">) {
  if (profile === "orig_tr") {
    setAudioPref("sub");
    setSubtitleLangPref("tr");
    setSecondarySubLangPref("off");
  } else if (profile === "tr_dub") {
    setAudioPref("dub");
    setSubtitleLangPref("off");
    setSecondarySubLangPref("off");
  } else if (profile === "orig_en") {
    setAudioPref("sub");
    setSubtitleLangPref("en");
    setSecondarySubLangPref("off");
  } else {
    setAudioPref("sub");
    setSubtitleLangPref("tr");
    setSecondarySubLangPref("en");
  }
}

function readMediaMemMap(): Record<string, MediaLangMemory> {
  try {
    const raw = localStorage.getItem(MEDIA_MEM_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MediaLangMemory>) : {};
  } catch {
    return {};
  }
}

export function getMediaLangMemory(mediaKey: string | null | undefined): MediaLangMemory | null {
  if (!mediaKey) return null;
  return readMediaMemMap()[mediaKey] ?? null;
}

export function setMediaLangMemory(mediaKey: string | null | undefined, patch: MediaLangMemory) {
  if (!mediaKey) return;
  const map = readMediaMemMap();
  const next = { ...map[mediaKey], ...patch };
  delete map[mediaKey];
  map[mediaKey] = next;
  const entries = Object.entries(map);
  const trimmed = entries.length > 100 ? Object.fromEntries(entries.slice(-100)) : map;
  localStorage.setItem(MEDIA_MEM_KEY, JSON.stringify(trimmed));
}

const LANG_MATCHERS: Record<Exclude<SubtitleLangPref, "auto" | "off">, RegExp> = {
  tr: /\btr\b|türk|turk|\btur\b/i,
  en: /\ben\b|\beng\b|ingiliz|english/i,
  de: /\bde\b|\bger\b|\bdeu\b|almanca|german/i,
  fr: /\bfr\b|\bfre\b|\bfra\b|fransız|french/i,
  es: /\bes\b|\bspa\b|ispanyol|spanish/i,
};

const AUDIO_ISO_MATCHERS: Record<string, RegExp> = {
  tr: /\btr\b|\btur\b|türk|turk/i,
  en: /\ben\b|\beng\b|english|ingiliz/i,
  ja: /\bja\b|\bjpn\b|japanese|japon/i,
  ko: /\bko\b|\bkor\b|korean|kore/i,
  es: /\bes\b|\bspa\b|spanish|ispanyol/i,
  fr: /\bfr\b|\bfre\b|\bfra\b|french|fransız/i,
  de: /\bde\b|\bger\b|\bdeu\b|german|alman/i,
  it: /\bit\b|\bita\b|italian|italyan/i,
  ru: /\bru\b|\brus\b|russian|rus/i,
};

export function pickBestAudioTrackIndex(
  tracks: { name?: string; lang?: string }[],
  pref: AudioPref,
  originalLanguage?: string,
): number {
  if (!tracks.length) return -1;
  const textOf = (t: { name?: string; lang?: string }) =>
    `${t.name ?? ""} ${t.lang ?? ""}`.toLocaleLowerCase("tr-TR");
  const isTr = (t: { name?: string; lang?: string }) => AUDIO_ISO_MATCHERS.tr.test(textOf(t));

  if (originalLanguage === "tr" || pref === "dub") {
    const trIdx = tracks.findIndex(isTr);
    if (trIdx >= 0) return trIdx;
    return -1;
  }

  if (pref === "sub") {
    const origRe = originalLanguage ? AUDIO_ISO_MATCHERS[originalLanguage.toLowerCase()] : undefined;
    if (origRe) {
      const idx = tracks.findIndex((t) => origRe.test(textOf(t)));
      if (idx >= 0) return idx;
    }
    const enIdx = tracks.findIndex((t) => AUDIO_ISO_MATCHERS.en.test(textOf(t)));
    if (enIdx >= 0) return enIdx;
    const origWord = tracks.findIndex((t) => /orig|orijinal/i.test(textOf(t)));
    if (origWord >= 0) return origWord;
    const nonTr = tracks.findIndex((t) => !isTr(t));
    if (nonTr >= 0) return nonTr;
  }

  return -1;
}

export function subtitleTrackMatchesLang(
  track: SubtitleTrack,
  lang: SubtitleLangPref,
): boolean {
  if (lang === "off") return false;
  if (lang === "auto") return true;
  return LANG_MATCHERS[lang].test(`${track.label} ${track.language}`);
}

export function pickBestSubtitleIndex(
  subs: SubtitleTrack[],
  pref = getSubtitleLangPref(),
  originalLanguage?: string,
  skipForNative = false,
): number {
  if (!subs.length || pref === "off") return -1;
  if (skipForNative && originalLanguage === "tr" && pref === "tr") return -1;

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

export function getSubtitleColor(): SubtitleColor {
  const v = localStorage.getItem(SUB_COLOR_KEY);
  return v === "yellow" || v === "cyan" ? v : "white";
}

export function setSubtitleColor(color: SubtitleColor) {
  localStorage.setItem(SUB_COLOR_KEY, color);
}

export const SUBTITLE_COLOR_CLASS: Record<SubtitleColor, string> = {
  white: "text-fg",
  yellow: "text-[#facc15]",
  cyan: "text-[#67e8f9]",
};

export function getSubtitlePos(): SubtitlePos {
  const v = localStorage.getItem(SUB_POS_KEY);
  return v === "mid" || v === "high" ? v : "low";
}

export function setSubtitlePos(pos: SubtitlePos) {
  localStorage.setItem(SUB_POS_KEY, pos);
}

export function getSubtitleOutline(): SubtitleOutline {
  return localStorage.getItem(SUB_OUTLINE_KEY) === "heavy" ? "heavy" : "normal";
}

export function setSubtitleOutline(outline: SubtitleOutline) {
  localStorage.setItem(SUB_OUTLINE_KEY, outline);
}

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

export function getVideoFitMode(): VideoFitMode {
  const v = localStorage.getItem(VIDEO_FIT_KEY);
  return v === "cover" || v === "zoom" ? v : "contain";
}

export function setVideoFitMode(mode: VideoFitMode) {
  localStorage.setItem(VIDEO_FIT_KEY, mode);
}

export function getAudioBoost(): number {
  const n = Number(localStorage.getItem(AUDIO_BOOST_KEY));
  return Number.isFinite(n) && n >= 1 && n <= 2 ? n : 1;
}

export function setAudioBoost(boost: number) {
  const clamped = Math.min(2, Math.max(1, Math.round(boost * 100) / 100));
  localStorage.setItem(AUDIO_BOOST_KEY, String(clamped));
}

export function getNightMode(): boolean {
  return localStorage.getItem(NIGHT_MODE_KEY) === "1";
}

export function setNightMode(enabled: boolean) {
  localStorage.setItem(NIGHT_MODE_KEY, enabled ? "1" : "0");
}

export function getSpoilerGuard(): boolean {
  return localStorage.getItem(SPOILER_GUARD_KEY) === "1";
}

export function setSpoilerGuard(enabled: boolean) {
  localStorage.setItem(SPOILER_GUARD_KEY, enabled ? "1" : "0");
}

export function getDiscordRpcEnabled(): boolean {
  return localStorage.getItem(DISCORD_RPC_KEY) === "1";
}

export function setDiscordRpcEnabled(enabled: boolean) {
  localStorage.setItem(DISCORD_RPC_KEY, enabled ? "1" : "0");
}

export function getDiscordClientId(): string {
  const custom = localStorage.getItem(DISCORD_CLIENT_ID_KEY)?.trim();
  return custom || DEFAULT_DISCORD_CLIENT_ID;
}

export function setDiscordClientId(id: string) {
  const cleaned = id.trim();
  if (cleaned) localStorage.setItem(DISCORD_CLIENT_ID_KEY, cleaned);
  else localStorage.removeItem(DISCORD_CLIENT_ID_KEY);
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

const AUTO_SYNC_KEY = "mozkantracker.desktop.auto_sub_sync";
const SUB_SYNC_KEY = "mozkantracker.desktop.sub_sync";
const MAX_SAVED_SYNCS = 150;

export function getAutoSubSync(): boolean {
  return localStorage.getItem(AUTO_SYNC_KEY) !== "0";
}

export function setAutoSubSync(enabled: boolean) {
  localStorage.setItem(AUTO_SYNC_KEY, enabled ? "1" : "0");
}

export interface SavedSubtitleSync {
  sync: SubtitleSync;
  manual: boolean;
}

function readSyncMap(): Record<string, { offset: number; scale: number; manual?: boolean }> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SUB_SYNC_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, { offset: number; scale: number; manual?: boolean }>)
      : {};
  } catch {
    return {};
  }
}

/** Bu yapım, kaynak ve altyazı için son eşitleme. */
export function readSubtitleSync(id: string): SavedSubtitleSync | null {
  const saved = id ? readSyncMap()[id] : undefined;
  if (!saved || !Number.isFinite(saved.offset) || !(saved.scale > 0)) return null;
  return { sync: { offset: saved.offset, scale: saved.scale }, manual: saved.manual === true };
}

export function writeSubtitleSync(id: string, { sync, manual }: SavedSubtitleSync) {
  if (!id) return;
  const map = readSyncMap();
  delete map[id];
  if (manual || sync.offset !== 0 || sync.scale !== 1) {
    map[id] = { offset: sync.offset, scale: sync.scale, ...(manual ? { manual } : {}) };
  }
  localStorage.setItem(SUB_SYNC_KEY, JSON.stringify(Object.fromEntries(Object.entries(map).slice(-MAX_SAVED_SYNCS))));
}
