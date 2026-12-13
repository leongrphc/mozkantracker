import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { isTauriRuntime } from "./tauri-api";
import { hasTmdbKey, tmdbDetail } from "./tmdb";
import type { TrackedItem } from "./tracker";
import { scopedKey } from "./profiles";
import { todayInTurkey } from "../../../shared/episodes";

const NOTIFIED_KEY = "mozkantracker.desktop.notified_eps";
const BATCH_SIZE = 8;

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

export async function checkNewEpisodeNotifications(trackedItems: TrackedItem[]) {
  if (!isTauriRuntime() || !hasTmdbKey()) return;

  const shows = trackedItems.filter(
    (i) => i.type === "tv" && (i.status === "watching" || i.status === "plan"),
  );
  if (shows.length === 0) return;

  const key = scopedKey(NOTIFIED_KEY);
  let granted = await isPermissionGranted();
  if (!granted) {
    const perm = await requestPermission();
    granted = perm === "granted";
  }
  if (!granted || key !== scopedKey(NOTIFIED_KEY)) return;

  const today = todayInTurkey();

  for (let i = 0; i < shows.length; i += BATCH_SIZE) {
    const batch = shows.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(batch.map((s) => tmdbDetail("tv", s.id)));
    if (key !== scopedKey(NOTIFIED_KEY)) return;
    const notified = getNotified();
    let changed = false;
    for (const r of results) {
      if (r.status !== "fulfilled") continue;
      const next = r.value.nextEpisodeToAir;
      if (!next || next.air_date !== today) continue;

      const tag = `${r.value.id}:s${next.season_number}e${next.episode_number}`;
      if (notified.has(tag)) continue;

      sendNotification({
        title: `Yeni Bölüm: ${r.value.title}`,
        body: `S${next.season_number}E${next.episode_number} · ${next.name} bugün yayınlandı!`,
      });
      notified.add(tag);
      changed = true;
    }
    if (changed) saveNotified(notified);
  }
}
