"use client";

import { getPosition, savePosition } from "./tracker";

export interface PlaybackEntry {
  time: number;
  duration: number;
  updatedAt: number;
}

const COMPLETE_RATIO = 0.95;
const END_WINDOW = 90;

export function readPlayback(key: string): PlaybackEntry | null {
  const item = getPosition(key);
  return item ? { time: item.position, duration: item.duration, updatedAt: item.updatedAt } : null;
}

export function isComplete(entry: PlaybackEntry | null) {
  if (!entry || entry.duration <= 0) return false;
  return (
    entry.time >= entry.duration * COMPLETE_RATIO ||
    entry.duration - entry.time <= END_WINDOW
  );
}

/** Yarım kalan bölümlerde ~5 saniye geriden devam etmek için konum döndürür. */
export function resumeTime(entry: PlaybackEntry | null) {
  if (!entry || isComplete(entry)) return 0;
  return Math.max(0, entry.time - 5);
}

export function savePlayback(
  key: string,
  time: number,
  duration: number,
  completed = false,
) {
  if (!Number.isFinite(time) || time <= 0) return;
  if (!Number.isFinite(duration)) return;
  const done =
    completed ||
    (duration > 0 &&
      (time >= duration * COMPLETE_RATIO || duration - time <= END_WINDOW));
  savePosition(key, {
    position: done ? duration || time : time,
    duration: duration > 0 ? duration : 0,
    updatedAt: Date.now(),
  });
}
