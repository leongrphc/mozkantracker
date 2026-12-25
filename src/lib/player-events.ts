/**
 * Gömülü oynatıcıların birbirinden farklı postMessage olaylarını tek biçime çevirir.
 * Gönderen pencere ve köken denetimi çağıranın (components/player.tsx) işidir.
 */
export interface PlayerEvent {
  kind:
    | "ready"
    | "meta"
    | "time"
    | "play"
    | "pause"
    | "seeked"
    | "rate"
    | "ended"
    | "next"
    | "error"
    | "close";
  time?: number;
  duration?: number;
  rate?: number;
  /** Süre tam saniyeye yuvarlanmış; gerçek konum [time, time + 1) aralığında. */
  coarse?: boolean;
}

type Message = Record<string, unknown>;

const num = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;

const isObject = (value: unknown): value is Message =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const KINDS: Record<string, PlayerEvent["kind"]> = {
  ready: "ready",
  loadedmetadata: "meta",
  timeupdate: "time",
  playerstatus: "time",
  play: "play",
  playing: "play",
  pause: "pause",
  seeked: "seeked",
  ratechange: "rate",
  ended: "ended",
};

function common(event: unknown, data: Message, coarse = false): PlayerEvent | null {
  const kind = typeof event === "string" && Object.hasOwn(KINDS, event) ? KINDS[event] : null;
  if (!kind) return null;
  return {
    kind,
    time: num(data.currentTime),
    duration: num(data.duration) || undefined,
    rate: num(data.playbackRate),
    coarse,
  };
}

function cinesrc(data: Message): PlayerEvent | null {
  if (typeof data.type !== "string" || !data.type.startsWith("cinesrc:")) return null;
  const name = data.type.slice("cinesrc:".length);
  if (name === "nextepisode") return { kind: "next" };
  if (name === "error" || name === "close") return { kind: name };
  return common(name, data);
}

function playerEvent(coarse: boolean) {
  return (data: Message) =>
    data.type === "PLAYER_EVENT" && isObject(data.data)
      ? common(data.data.event, data.data, coarse)
      : null;
}

/** VidSrc olaylarda süreyi yuvarlar; hemen ardından gelen MEDIA_DATA ise kesindir. */
function vidsrcParty(data: Message): PlayerEvent | null {
  if (data.type !== "MEDIA_DATA") return playerEvent(true)(data);
  if (!isObject(data.data)) return null;
  const latest = Object.values(data.data)
    .filter(isObject)
    .sort((a, b) => (num(b.last_updated) ?? 0) - (num(a.last_updated) ?? 0))[0];
  if (!latest || !isObject(latest.progress)) return null;
  const time = num(latest.progress.watched);
  if (time === undefined) return null;
  return { kind: "time", time, duration: num(latest.progress.duration) || undefined };
}

interface Adapter {
  read: (data: Message) => PlayerEvent | null;
  /** Konuma gitme mesajı; desteklenmiyorsa tanımsız. */
  seek?: (time: number) => Message;
}

const ADAPTERS: Record<string, Adapter> = {
  cinesrc: {
    read: cinesrc,
    seek: (time) => ({ type: "cinesrc:command", command: "seek", args: [time] }),
  },
  "vidsrc-party": {
    read: vidsrcParty,
    seek: (value) => ({ type: "PLAYER_COMMAND", command: "seek", value }),
  },
  vidnest: {
    read: (data) => (data.source === "vidnest-player" ? common(data.event, data, true) : null),
    seek: (time) => ({ action: "seek", time }),
  },
  vidlink: { read: playerEvent(false) },
  vidfast: {
    read: playerEvent(false),
    seek: (time) => ({ command: "seek", time }),
  },
};

export function readPlayerEvent(sourceId: string, data: unknown): PlayerEvent | null {
  return isObject(data) ? (ADAPTERS[sourceId]?.read(data) ?? null) : null;
}

export function seekMessage(sourceId: string, time: number) {
  return ADAPTERS[sourceId]?.seek?.(time) ?? null;
}

/**
 * Kaynağın kendi altyazısını kapatır (bizimki açıkken çift görünmesin) ve konuma
 * gitme komutu olmayan kaynağa kaldığı yeri adresle bildirir.
 */
export function embedUrl(
  source: { id: string; src: string },
  opts: { ownSubtitles: boolean; startAt: number },
) {
  const url = new URL(source.src);
  if (opts.ownSubtitles) {
    for (const name of ["sub", "sub_file", "sub_label"]) url.searchParams.delete(name);
  }
  if (source.id === "vidlink" && opts.startAt > 0) {
    url.searchParams.set("startAt", String(Math.floor(opts.startAt)));
  }
  return url.toString();
}
