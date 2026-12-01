import { Upload } from "lucide-react";
import { useRef } from "react";
import type {
  AudioPref,
  SubtitleBg,
  SubtitleSize,
} from "@/lib/player-prefs";

interface PlayerSettingsMenuProps {
  audioPref: AudioPref;
  onAudioPrefChange: (pref: AudioPref) => void;
  levels: { index: number; height: number }[];
  activeLevel: number;
  onQualityChange: (levelIdx: number) => void;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  hasSubtitles: boolean;
  externalSubName: string | null;
  onUploadExternalSub: (file: File) => void;
  onClearExternalSub: () => void;
  subSize: SubtitleSize;
  onSubSizeChange: (size: SubtitleSize) => void;
  subBg: SubtitleBg;
  onSubBgChange: (bg: SubtitleBg) => void;
  subOffset: number;
  onSubOffsetDelta: (delta: number) => void;
  sleepMin: number;
  onSleepMinChange: (min: number) => void;
}

export function PlayerSettingsMenu({
  audioPref,
  onAudioPrefChange,
  levels,
  activeLevel,
  onQualityChange,
  playbackRate,
  onPlaybackRateChange,
  hasSubtitles,
  externalSubName,
  onUploadExternalSub,
  onClearExternalSub,
  subSize,
  onSubSizeChange,
  subBg,
  onSubBgChange,
  subOffset,
  onSubOffsetDelta,
  sleepMin,
  onSleepMinChange,
}: PlayerSettingsMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="absolute bottom-20 right-5 z-30 w-76 space-y-3 rounded-2xl border border-line bg-surface/95 p-4 text-xs shadow-2xl backdrop-blur">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          Ses / Altyazı Önceliği
        </p>
        <div className="mt-1.5 grid grid-cols-3 gap-1">
          {(
            [
              ["any", "Varsayılan"],
              ["sub", "Altyazı"],
              ["dub", "Dublaj"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onAudioPrefChange(id)}
              className={`rounded-lg py-1.5 font-medium ${
                audioPref === id
                  ? "bg-accent text-accent-ink"
                  : "bg-surface-2 text-muted hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {levels.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Video Kalitesi
          </p>
          <select
            value={activeLevel}
            onChange={(e) => onQualityChange(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-fg"
          >
            <option value={-1}>Otomatik</option>
            {levels.map((l) => (
              <option key={l.index} value={l.index}>
                {l.height}p
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          Oynatma Hızı
        </p>
        <div className="mt-1.5 grid grid-cols-5 gap-1">
          {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => onPlaybackRateChange(rate)}
              className={`rounded-lg py-1 font-medium ${
                playbackRate === rate
                  ? "bg-accent text-accent-ink"
                  : "bg-surface-2 text-muted hover:text-fg"
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-line/70 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Harici Altyazı
          </span>
          <div className="flex items-center gap-1.5">
            {externalSubName && (
              <button
                type="button"
                onClick={onClearExternalSub}
                className="text-[11px] text-danger hover:underline"
              >
                Kaldır
              </button>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg hover:border-accent"
            >
              <Upload className="h-3 w-3" /> .srt / .vtt
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".srt,.vtt,text/vtt,application/x-subrip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadExternalSub(f);
              e.target.value = "";
            }}
          />
        </div>
        {externalSubName && (
          <p className="truncate text-[11px] text-accent">Yüklü: {externalSubName}</p>
        )}
      </div>

      {hasSubtitles && (
        <>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Altyazı Boyutu
            </p>
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              {(["sm", "md", "lg", "xl"] as SubtitleSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onSubSizeChange(sz)}
                  className={`rounded-lg py-1 font-medium uppercase ${
                    subSize === sz
                      ? "bg-accent text-accent-ink"
                      : "bg-surface-2 text-muted hover:text-fg"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Altyazı Arka Planı
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              {(
                [
                  ["dark", "Koyu"],
                  ["soft", "Yarı Saydam"],
                  ["transparent", "Şeffaf"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSubBgChange(id)}
                  className={`rounded-lg py-1 font-medium ${
                    subBg === id
                      ? "bg-accent text-accent-ink"
                      : "bg-surface-2 text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-muted">Altyazı Senkron</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSubOffsetDelta(-0.5)}
                className="rounded bg-surface-2 px-2 py-1 text-fg hover:bg-line"
              >
                -0.5s
              </button>
              <span className="w-11 text-center tabular-nums text-accent">
                {subOffset > 0 ? `+${subOffset}s` : `${subOffset}s`}
              </span>
              <button
                type="button"
                onClick={() => onSubOffsetDelta(0.5)}
                className="rounded bg-surface-2 px-2 py-1 text-fg hover:bg-line"
              >
                +0.5s
              </button>
            </div>
          </div>
        </>
      )}

      <div className="flex items-center justify-between">
        <span className="text-muted">Uyku Zamanlayıcı</span>
        <select
          value={sleepMin}
          onChange={(e) => onSleepMinChange(Number(e.target.value))}
          className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-fg"
        >
          <option value={0}>Kapalı</option>
          <option value={15}>15 dk</option>
          <option value={30}>30 dk</option>
          <option value={45}>45 dk</option>
          <option value={60}>60 dk</option>
        </select>
      </div>
    </div>
  );
}
