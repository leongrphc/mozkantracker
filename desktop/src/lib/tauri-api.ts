import { invoke } from "@tauri-apps/api/core";
import { isIOS, isTauriRuntime } from "./platform";

export type ScraperMediaType = "movie" | "series";

export interface EpisodeItem {
  title: string;
  url: string;
  season: number;
  episode: number;
}

export interface SubtitleTrack {
  file: string;
  label: string;
  language: string;
  default: boolean;
}

export interface StreamVariant {
  label: string;
  streamUrl: string;
  referer: string;
  quality: string;
  isHls: boolean;
  subtitles: SubtitleTrack[];
}

export interface StreamResult {
  streamUrl: string;
  referer: string;
  quality: string;
  isHls: boolean;
  subtitles: SubtitleTrack[];
  sources: StreamVariant[];
}

export interface AlternateMatch {
  providerId: string;
  providerName: string;
  url: string;
  title: string;
  mediaType: ScraperMediaType;
}

export interface ScraperMediaItem {
  title: string;
  originalTitle?: string | null;
  url: string;
  poster: string;
  year?: string | null;
  rating?: string | null;
  description?: string | null;
  mediaType: ScraperMediaType;
  providerId: string;
  providerName: string;
  episodes: EpisodeItem[];
  alternateMatches: AlternateMatch[];
}

export interface ProviderInfo {
  id: string;
  name: string;
  supportsSeries: boolean;
}

export interface ProviderHealth {
  id: string;
  name: string;
  ok: boolean;
  latencyMs: number;
  count: number;
}

export interface LiveChannel {
  id: string;
  name: string;
  logo: string;
  group: string;
  quality: string;
  url: string;
  isPartTime: boolean;
  isGeoBlocked: boolean;
  tvgId: string;
  tvgName: string;
  chno: number | null;
  hasCatchup: boolean;
  source?: string;
}

export type IptvSourceInput =
  | { kind: "m3u"; url?: string; text?: string }
  | { kind: "xtream"; server: string; username: string; password: string };

export interface IptvList {
  channels: LiveChannel[];
  epgUrl: string;
  account: {
    expiresAt: number | null;
    maxConnections: number | null;
    activeConnections: number | null;
    status: string;
  } | null;
}

export interface Programme {
  start: number;
  stop: number;
  title: string;
  desc: string;
}

export interface EpgQuery {
  id: string;
  tvgId: string;
  names: string[];
}

export interface CastDevice {
  id: string;
  name: string;
  model: string;
  host: string;
  port: number;
}

export interface CastStatus {
  active: boolean;
  device: string;
  title: string;
  state: string;
  position: number;
  duration: number;
  error?: string | null;
}

export interface Diagnostics {
  appVersion: string;
  tauriVersion: string;
  os: string;
  arch: string;
  logPath: string;
  logTail: string;
}

export interface ReceivePoll {
  /** Diğer cihazın gönderdiği yedek; bir kez verilir. */
  payload: string | null;
  /** Çok fazla yanlış PIN denendi: alıcı kapandı, yeni kod gerekir. */
  locked: boolean;
}

export interface ReceiveInfo {
  code: string;
  address: string;
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface LatestRelease {
  version: string;
  notes: string;
  pageUrl: string;
  assets: ReleaseAsset[];
}

export interface TvClient {
  id: string;
  name: string;
  state: string;
  position: number;
  duration: number;
  error?: string | null;
}

export interface TvSession {
  active: boolean;
  device?: string;
  title?: string;
  state?: string;
  position?: number;
  duration?: number;
  error?: string | null;
}

export interface OfflineDownloadRequest {
  id: string;
  title: string;
  tmdbId?: number;
  mediaType?: "movie" | "tv";
  season?: number;
  episode?: number;
  poster?: string;
  quality?: string;
  streamUrl: string;
  isHls: boolean;
  subtitleUrl?: string;
  subtitleVtt?: string;
  subtitleLabel?: string;
}

export interface OfflineItem {
  id: string;
  title: string;
  tmdbId?: number;
  mediaType?: string;
  season?: number;
  episode?: number;
  poster?: string;
  quality?: string;
  isHls: boolean;
  hasSubtitle: boolean;
  subtitleLabel?: string;
  bytes: number;
  createdAt: number;
  status: string;
  progress: number;
  doneSegments: number;
  totalSegments: number;
  error?: string | null;
  playUrl?: string | null;
  subtitleUrl?: string | null;
  posterUrl?: string | null;
  canRetry?: boolean;
}

export { isIOS, isTauriRuntime };

export const desktopApi = {
  providers: () =>
    isTauriRuntime() ? invoke<ProviderInfo[]>("get_providers") : Promise.resolve([]),

  setDisabledProviders: (ids: string[]) =>
    isTauriRuntime() ? invoke<void>("set_disabled_providers", { ids }) : Promise.resolve(),

  getDisabledProviders: () =>
    isTauriRuntime() ? invoke<string[]>("get_disabled_providers") : Promise.resolve([]),

  checkProvidersHealth: () =>
    isTauriRuntime() ? invoke<ProviderHealth[]>("check_providers_health") : Promise.resolve([]),

  setMinimizeToTray: (enabled: boolean) =>
    isTauriRuntime() ? invoke<void>("set_minimize_to_tray", { enabled }) : Promise.resolve(),

  popular: (forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<ScraperMediaItem[]>("get_popular", { forceRefresh })
      : Promise.resolve([]),

  search: (query: string) =>
    isTauriRuntime()
      ? invoke<ScraperMediaItem[]>("search_media", { query })
      : Promise.resolve([]),

  details: (item: ScraperMediaItem) =>
    isTauriRuntime()
      ? invoke<ScraperMediaItem | null>("get_media_details", { item })
      : Promise.resolve(null),

  movieStream: (item: ScraperMediaItem, forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<StreamResult | null>("extract_movie_stream", { item, forceRefresh })
      : Promise.resolve(null),

  episodeStream: (series: ScraperMediaItem, episode: EpisodeItem, forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<StreamResult | null>("extract_episode_stream", {
          series,
          episode,
          forceRefresh,
        })
      : Promise.resolve(null),

  liveChannels: (forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<LiveChannel[]>("live_channels", { forceRefresh })
      : Promise.resolve([]),

  iptvLoad: (source: IptvSourceInput, forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<IptvList>("iptv_load", { source, forceRefresh })
      : Promise.reject(new Error("IPTV yalnızca masaüstü uygulamasında çalışır.")),

  iptvEpg: (url: string, channels: EpgQuery[], forceRefresh = false) =>
    isTauriRuntime()
      ? invoke<Record<string, Programme[]>>("iptv_epg", { url, channels, forceRefresh })
      : Promise.resolve({}),

  castDiscover: () =>
    isTauriRuntime() ? invoke<CastDevice[]>("cast_discover") : Promise.resolve([]),

  castPlay: (opts: {
    device: CastDevice;
    url: string;
    title: string;
    poster?: string;
    isHls: boolean;
    isLive?: boolean;
    startAt?: number;
  }) => invoke<void>("cast_play", opts),

  castCommand: (action: "play" | "pause" | "stop" | "seek", seconds?: number) =>
    invoke<void>("cast_command", { action, seconds }),

  castStatus: () =>
    isTauriRuntime()
      ? invoke<CastStatus>("cast_status")
      : Promise.resolve({
          active: false,
          device: "",
          title: "",
          state: "",
          position: 0,
          duration: 0,
        }),

  transferReceiveStart: () => invoke<ReceiveInfo>("transfer_receive_start"),
  transferReceivePoll: () => invoke<ReceivePoll>("transfer_receive_poll"),
  diagnosticsReport: () => invoke<Diagnostics>("diagnostics_report"),
  transferReceiveStop: () => invoke<void>("transfer_receive_stop"),
  transferSend: (code: string, payload: string) =>
    invoke<void>("transfer_send", { code, payload }),

  panicShortcut: () =>
    isTauriRuntime() ? invoke<string | null>("panic_shortcut") : Promise.resolve(null),

  setPanicShortcut: (shortcut: string) =>
    isTauriRuntime()
      ? invoke<string | null>("set_panic_shortcut", { shortcut })
      : Promise.resolve(null),

  tmdbRequest: <T>(key: string, path: string, params: Record<string, string>) =>
    invoke<T>("tmdb_request", { key, path, params }),

  saveBackup: (name: string, contents: string) =>
    invoke<string>("save_backup", { name, contents }),
  savePicture: (name: string, base64: string) =>
    invoke<string>("save_picture", { name, base64 }),

  latestRelease: () => invoke<LatestRelease>("latest_release"),

  openExternalPlayer: (player: "vlc" | "mpv", url: string) =>
    invoke<void>("open_external_player", { player, url }),

  discordSetActivity: (opts: {
    clientId: string;
    details: string;
    stateText: string;
    startTs?: number;
    endTs?: number;
  }) =>
    isTauriRuntime()
      ? invoke<void>("discord_set_activity", opts)
      : Promise.resolve(),

  discordClearActivity: () =>
    isTauriRuntime() ? invoke<void>("discord_clear_activity") : Promise.resolve(),

  offlineList: () =>
    isTauriRuntime() ? invoke<OfflineItem[]>("offline_list") : Promise.resolve([]),

  offlineStart: (req: OfflineDownloadRequest) =>
    invoke<OfflineItem>("offline_start", { req }),

  offlineCancel: (id: string) =>
    invoke<void>("offline_cancel", { id }),

  offlineDelete: (id: string) =>
    invoke<void>("offline_delete", { id }),

  offlineRetry: (id: string) =>
    invoke<OfflineItem>("offline_retry", { id }),

  tvPageStart: (code: string) => invoke<string>("tv_page_start", { code }),
  tvPageStop: () => invoke<void>("tv_page_stop"),
  tvPageClients: () => invoke<TvClient[]>("tv_page_clients"),
  tvPagePlay: (opts: {
    target: string;
    url: string;
    title: string;
    poster?: string;
    isHls: boolean;
    isLive?: boolean;
    startAt?: number;
  }) => invoke<void>("tv_page_play", opts),
  tvPageCommand: (action: "play" | "pause" | "stop" | "seek", seconds?: number) =>
    invoke<void>("tv_page_command", { action, seconds }),
  tvPageSession: () => invoke<TvSession>("tv_page_session"),
};

export function playableSources(stream: StreamResult | null): StreamVariant[] {
  if (!stream) return [];
  const valid = stream.sources.filter((s) => s.streamUrl);
  if (valid.length > 0) return valid;
  if (!stream.streamUrl) return [];
  return [
    {
      label: stream.quality || "Varsayılan",
      streamUrl: stream.streamUrl,
      referer: stream.referer,
      quality: stream.quality,
      isHls: stream.isHls,
      subtitles: stream.subtitles,
    },
  ];
}
