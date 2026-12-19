import {
  cancel,
  isPermissionGranted,
  pending,
  requestPermission,
  Schedule,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { isIOS } from "./platform";
import { isTauriRuntime } from "./tauri-api";
import { hasTmdbKey, tmdbDetail } from "./tmdb";
import type { TrackedItem } from "./tracker";
import { scopedKey } from "./profiles";
import { todayInTurkey } from "../../../shared/episodes";

const NOTIFIED_KEY = "mozkantracker.desktop.notified_eps";
const BATCH_SIZE = 8;
/** iOS en fazla 64 bekleyen yerel bildirim tutar; biraz pay bırakılır. */
const MAX_SCHEDULED = 60;
const SCHEDULE_DAYS = 14;
/** Bölüm günü bildirimin geleceği saat (İstanbul, UTC+3, yaz saati yok). */
const NOTIFY_HOUR_TR = 19;

function getNotified(): Set<string> {
  try {
    const raw = localStorage.getItem(scopedKey(NOTIFIED_KEY));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveNotified(set: Set<string>) {
  localStorage.setItem(scopedKey(NOTIFIED_KEY), JSON.stringify(Array.from(set).slice(-100)));
}

export interface NextEpisode {
  showId: number;
  title: string;
  season: number;
  episode: number;
  name: string;
  airDate: string;
}

export interface PlannedNotification {
  /** Bölüme göre sabit kimlik: aynı bölüm iki kez planlanmaz. */
  id: number;
  tag: string;
  title: string;
  body: string;
  at: Date;
}

export function episodeTag(e: Pick<NextEpisode, "showId" | "season" | "episode">): string {
  return `${e.showId}:s${e.season}e${e.episode}`;
}

/** Etiketten 31 bitlik sabit bildirim kimliği (FNV-1a). */
export function notificationId(tag: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < tag.length; i++) {
    h ^= tag.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) & 0x7fffffff;
}

/**
 * Önümüzdeki iki haftada yayınlanacak bölümler için bildirim planı: bölüm günü
 * İstanbul saatiyle 19.00'da. Saati geçmiş olanlar planlanmaz; onları açılıştaki
 * anlık kontrol bildirir.
 */
export function planEpisodeNotifications(episodes: NextEpisode[], now = new Date()): PlannedNotification[] {
  const horizon = now.getTime() + SCHEDULE_DAYS * 86_400_000;
  const hour = String(NOTIFY_HOUR_TR).padStart(2, "0");
  return episodes
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.airDate))
    .map((e) => {
      const tag = episodeTag(e);
      return {
        id: notificationId(tag),
        tag,
        title: `Yeni Bölüm: ${e.title}`,
        body: `S${e.season}E${e.episode} · ${e.name} bugün yayında`,
        at: new Date(`${e.airDate}T${hour}:00:00+03:00`),
      };
    })
    .filter((n) => n.at.getTime() > now.getTime() && n.at.getTime() <= horizon)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED);
}

async function fetchNextEpisodes(shows: TrackedItem[], stillCurrent: () => boolean): Promise<NextEpisode[] | null> {
  const out: NextEpisode[] = [];
  for (let i = 0; i < shows.length; i += BATCH_SIZE) {
    const batch = shows.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(batch.map((s) => tmdbDetail("tv", s.id)));
    if (!stillCurrent()) return null;
    for (const r of results) {
      if (r.status !== "fulfilled") continue;
      const next = r.value.nextEpisodeToAir;
      if (!next?.air_date) continue;
      out.push({
        showId: r.value.id,
        title: r.value.title,
        season: next.season_number,
        episode: next.episode_number,
        name: next.name,
        airDate: next.air_date,
      });
    }
  }
  return out;
}

/**
 * iPhone'da uygulama arka planda çalışmadığı için bölümler önceden sistem
 * bildirimi olarak planlanır. Önceki plan (başka profil, listeden çıkan dizi,
 * değişen tarih) silinip yeniden kurulur. Planlananların etiketleri döner.
 */
async function scheduleUpcoming(episodes: NextEpisode[]): Promise<Set<string>> {
  const plan = planEpisodeNotifications(episodes);
  try {
    const old = await pending();
    if (old.length) await cancel(old.map((n) => n.id));
  } catch {
    // eski plan okunamadıysa aynı kimliklerle üzerine yazılır
  }
  const scheduled = new Set<string>();
  for (const n of plan) {
    try {
      sendNotification({ id: n.id, title: n.title, body: n.body, schedule: Schedule.at(n.at) });
      scheduled.add(n.tag);
    } catch {
      // tek bir bildirim planlanamazsa diğerleri devam etsin
    }
  }
  return scheduled;
}

export async function checkNewEpisodeNotifications(trackedItems: TrackedItem[]) {
  if (!isTauriRuntime() || !hasTmdbKey()) return;

  const shows = trackedItems.filter(
    (i) => i.type === "tv" && (i.status === "watching" || i.status === "plan"),
  );
  if (shows.length === 0 && !isIOS()) return;

  const key = scopedKey(NOTIFIED_KEY);
  const stillCurrent = () => key === scopedKey(NOTIFIED_KEY);
  let granted = await isPermissionGranted();
  if (!granted) {
    const perm = await requestPermission();
    granted = perm === "granted";
  }
  if (!granted || !stillCurrent()) return;

  const episodes = await fetchNextEpisodes(shows, stillCurrent);
  if (!episodes) return;

  const notified = getNotified();
  let changed = false;
  if (isIOS()) {
    // Planlanan bölümler kendi saatinde gelir; aşağıda bir daha bildirilmez.
    for (const tag of await scheduleUpcoming(episodes)) {
      if (!notified.has(tag)) {
        notified.add(tag);
        changed = true;
      }
    }
    if (!stillCurrent()) return;
  }

  const today = todayInTurkey();
  for (const e of episodes) {
    if (e.airDate !== today) continue;
    const tag = episodeTag(e);
    if (notified.has(tag)) continue;

    sendNotification({
      title: `Yeni Bölüm: ${e.title}`,
      body: `S${e.season}E${e.episode} · ${e.name} bugün yayınlandı!`,
    });
    notified.add(tag);
    changed = true;
  }
  if (changed) saveNotified(notified);
}
