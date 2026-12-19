import { useEffect, type RefObject } from "react";
import { getDiscordClientId, getDiscordRpcEnabled } from "@/lib/player-prefs";
import { desktopApi, isIOS, isTauriRuntime } from "@/lib/tauri-api";

interface NowPlaying {
  playing: boolean;
  title: string;
  mediaType?: "movie" | "tv";
  season?: number;
  episode?: number;
}

/** Discord Rich Presence: oynarken ne izlendiğini ve kalan süreyi gösterir. */
export function useDiscordPresence(videoRef: RefObject<HTMLVideoElement | null>, now: NowPlaying) {
  const { playing, title, mediaType, season, episode } = now;

  useEffect(() => {
    if (!isTauriRuntime() || isIOS() || !getDiscordRpcEnabled()) return;
    if (!playing) {
      void desktopApi.discordClearActivity();
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const v = videoRef.current;
    const rem =
      v && Number.isFinite(v.duration) && v.duration > v.currentTime
        ? Math.floor(v.duration - v.currentTime)
        : 0;
    const stateText =
      season && episode
        ? `S${season}E${episode} · İzliyor`
        : mediaType === "tv"
          ? "Dizi İzliyor"
          : "Film İzliyor";
    void desktopApi.discordSetActivity({
      clientId: getDiscordClientId(),
      details: title,
      stateText,
      startTs: nowSec,
      endTs: rem > 0 ? nowSec + rem : undefined,
    });
  }, [videoRef, playing, title, season, episode, mediaType]);

  useEffect(
    () => () => {
      if (isTauriRuntime() && !isIOS()) void desktopApi.discordClearActivity();
    },
    [],
  );
}
