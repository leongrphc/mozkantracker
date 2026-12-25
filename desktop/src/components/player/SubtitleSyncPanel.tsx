import { Check, Ear, Hand, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { SubtitleCue } from "@/lib/vtt";
import type { SyncState } from "./use-subtitle-sync";

export const formatOffset = (value: number) =>
  `${value > 0 ? "+" : ""}${value.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} sn`;

function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const rest = `${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return h ? `${h}:${rest}` : rest;
}

const Line = memo(function Line({
  cue,
  active,
  onTap,
}: {
  cue: SubtitleCue;
  active: boolean;
  onTap: (cue: SubtitleCue) => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={active || undefined}
        onClick={() => onTap(cue)}
        className={`flex w-full gap-3 rounded px-2.5 py-2 text-left text-[13px] leading-snug [content-visibility:auto] [contain-intrinsic-size:auto_36px] ${
          active ? "bg-accent text-accent-ink" : "text-fg hover:bg-surface-2"
        }`}
      >
        <span className="shrink-0 tabular-nums opacity-60">{clock(cue.start)}</span>
        <span className="whitespace-pre-line">{cue.text}</span>
      </button>
    </li>
  );
});

const button =
  "rounded-md border border-line bg-surface-2 px-2.5 py-1.5 font-medium text-fg hover:border-accent disabled:opacity-40";

interface Props {
  cues: SubtitleCue[];
  /** Altyazının kendi zamanında şu an neresi. */
  time: number;
  offset: number;
  state: SyncState;
  auto: boolean;
  /** Bu kaynakta otomatik eşitleme için ses veya örnek altyazı var mı. */
  autoPossible: boolean;
  /** Dakikalarca dinlendi ama güvenilir bir yer bulunamadı (çoğu zaman altyazı başka sürüme ait). */
  unsure: boolean;
  onAutoChange: (auto: boolean) => void;
  onMove: (delta: number) => void;
  onTap: (cue: SubtitleCue) => void;
  onRelease: () => void;
  onClose: () => void;
}

/** Altyazı eşitleme: otomatik durumu, ince ayar ve dokunulacak replikler. */
export function SubtitleSyncPanel({
  cues,
  time,
  offset,
  state,
  auto,
  autoPossible,
  unsure,
  onAutoChange,
  onMove,
  onTap,
  onRelease,
  onClose,
}: Props) {
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const listRef = useRef<HTMLUListElement>(null);

  let active = -1;
  for (let i = 0; i < cues.length && cues[i]!.start <= time; i++) active = i;

  const needle = query.trim().toLocaleLowerCase("tr-TR");
  const shown = useMemo(
    () =>
      cues
        .map((cue, index) => ({ cue, index }))
        .filter(({ cue }) => !needle || cue.text.toLocaleLowerCase("tr-TR").includes(needle)),
    [cues, needle],
  );

  useEffect(() => {
    const list = listRef.current;
    if (!follow || needle || !list) return;
    const line = list.children[Math.max(0, active)] as HTMLElement | undefined;
    if (line) list.scrollTop = line.offsetTop - list.clientHeight / 2 + line.offsetHeight / 2;
  }, [active, follow, needle, cues.length]);

  const status =
    state === "manual"
      ? { icon: Hand, text: "Elle ayarlandı" }
      : !auto
        ? { icon: Hand, text: "Otomatik kapalı. Duyduğun repliğe dokun" }
        : state === "synced"
          ? { icon: Check, text: offset === 0 ? "Altyazı sesle uyumlu" : "Kendiliğinden eşitlendi" }
          : unsure
            ? { icon: Hand, text: "Altyazı bu videoya oturmadı. Repliğe dokun veya başka altyazı seç" }
            : autoPossible
            ? { icon: Ear, text: "Film dinleniyor, altyazı kendiliğinden oturacak" }
            : { icon: Hand, text: "Bu kaynakta otomatik yapılamıyor. Duyduğun repliğe dokun" };

  return (
    <section
      aria-label="Altyazı eşitleme"
      data-player-settings
      className="absolute bottom-24 right-5 top-20 z-30 flex w-80 flex-col gap-3 rounded-md border border-line bg-surface/95 p-4 text-xs shadow-2xl backdrop-blur max-sm:inset-x-3 max-sm:bottom-32 max-sm:top-auto max-sm:h-[46vh] max-sm:w-auto [@media(max-height:500px)]:bottom-16 [@media(max-height:500px)]:top-3 [@media(max-height:500px)]:h-auto"
    >
      <div className="flex items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold text-fg">Altyazı eşitleme</h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => onAutoChange(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Otomatik
        </label>
        <button type="button" onClick={onClose} aria-label="Eşitleme panelini kapat" className="rounded p-1 text-muted hover:text-fg">
          <X className="h-4 w-4" />
        </button>
      </div>

      <p role="status" className="flex items-start gap-2 text-fg">
        <status.icon className="mt-px h-3.5 w-3.5 shrink-0 text-accent" />
        {status.text}
      </p>

      <div className="flex items-center gap-1.5">
        <button type="button" className={button} title="Altyazı geç geliyor (G)" onClick={() => onMove(-0.25)}>
          Geç geliyor
        </button>
        <span data-testid="sync-offset" className="min-w-14 flex-1 text-center font-semibold tabular-nums text-accent">
          {formatOffset(offset)}
        </span>
        <button type="button" className={button} title="Altyazı erken geliyor (H)" onClick={() => onMove(0.25)}>
          Erken geliyor
        </button>
      </div>
      {state === "manual" && (
        <button type="button" className={button} onClick={onRelease}>
          {auto ? "Otomatiğe dön" : "Sıfırla"}
        </button>
      )}

      <div className="flex gap-1.5">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Replik ara…"
          aria-label="Replik ara"
          className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 py-1.5 text-fg max-sm:text-base"
        />
        {!follow && (
          <button type="button" className={button} onClick={() => setFollow(true)}>
            Takip et
          </button>
        )}
      </div>
      <ul
        ref={listRef}
        onWheel={() => setFollow(false)}
        onTouchMove={() => setFollow(false)}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md border border-line/70 bg-bg/60 p-1"
      >
        {shown.map(({ cue, index }) => (
          <Line key={index} cue={cue} active={index === active} onTap={onTap} />
        ))}
        {shown.length === 0 && <li className="p-3 text-center text-muted">Replik bulunamadı.</li>}
      </ul>
    </section>
  );
}
