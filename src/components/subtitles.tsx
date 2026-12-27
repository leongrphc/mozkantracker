"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { SubtitleCue } from "../../shared/vtt";
import {
  setSubtitlePrefs,
  SUBTITLE_BACKGROUNDS,
  SUBTITLE_COLORS,
  SUBTITLE_LANGUAGES,
  SUBTITLE_POSITIONS,
  SUBTITLE_SIZES,
  type SubtitlePrefs,
} from "@/lib/subtitle-store";
import type { Subtitles } from "@/lib/use-subtitles";

const chip =
  "shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-fg hover:border-fg/60 disabled:opacity-40";
const chipOn = "shrink-0 rounded-full border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink";
const field =
  "min-w-0 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-fg focus:border-accent";

const clockLabel = (sec: number) => {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${h ? `${h}:` : ""}${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
};

export const offsetLabel = (offset: number) =>
  `${offset > 0 ? "+" : offset < 0 ? "−" : ""}${Math.abs(offset).toLocaleString("tr-TR", {
    maximumFractionDigits: 2,
  })} sn`;

/** Videonun üstündeki yazı. Tıklamalar alttaki oynatıcıya geçer. */
function SubtitleText({ text, prefs }: { text: string; prefs: SubtitlePrefs }) {
  if (!text) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-0 flex justify-center px-[5%] text-center"
      style={{ bottom: SUBTITLE_POSITIONS[prefs.position] }}
    >
      <p
        data-testid="subtitle-text"
        className="whitespace-pre-line rounded px-[0.45em] py-[0.12em] font-sans font-semibold leading-snug"
        style={{
          fontSize: `clamp(13px, ${SUBTITLE_SIZES[prefs.size]}cqw, 84px)`,
          color: SUBTITLE_COLORS[prefs.color],
          background: SUBTITLE_BACKGROUNDS[prefs.background],
          textShadow: "0 0 3px #000, 0 1px 3px #000, 0 2px 6px rgb(0 0 0 / 0.8)",
        }}
      >
        {text}
      </p>
    </div>
  );
}

/** `page`: tarayıcı tam ekranı yokken (iPhone) videonun sayfa içinde bütün ekrana yayılması. */
type Fullscreen = "none" | "source" | "stage" | "page";

/**
 * Yayılan sahne. Telefon dik tutuluyorsa yan çevrilir; böylece ekran döndürme kilidi açıkken de
 * film bütün ekranı kaplar. iframe'in yeri değişmez, video baştan yüklenmez.
 */
export const PAGE_FULLSCREEN =
  "fixed left-0 top-0 z-[60] h-dvh w-dvw overflow-hidden bg-black portrait:left-full portrait:h-[100dvw] portrait:w-[100dvh] portrait:origin-top-left portrait:rotate-90";

const WIDE = "(min-width: 768px)";
const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** Panelin açıklığı ve nerede duracağı: geniş ekranda videonun üstünde, telefonda altında. */
export function useSubtitlePanel(
  subs: Subtitles,
  frameRef: RefObject<HTMLIFrameElement | null>,
  stageRef: RefObject<HTMLDivElement | null>,
) {
  const [open, setOpen] = useState(false);
  const [native, setNative] = useState<Exclude<Fullscreen, "page">>("none");
  const [spread, setSpread] = useState(false);
  const fullscreen: Fullscreen = spread ? "page" : native;
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);

  useEffect(() => {
    const onChange = () => {
      const el = document.fullscreenElement;
      setNative(!el ? "none" : el === frameRef.current ? "source" : el === stageRef.current ? "stage" : "none");
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [frameRef, stageRef]);

  useEffect(() => {
    if (!spread) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSpread(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [spread]);

  const { move, status } = subs;
  useEffect(() => {
    if (status !== "ready") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, select, textarea, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "g") move(-0.25);
      else if (key === "h") move(0.25);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, status]);

  const on = status !== "off";
  return {
    on,
    open: on && open,
    /** Panel videonun üzerinde mi duruyor. */
    docked: wide || fullscreen === "stage" || fullscreen === "page",
    fullscreen,
    toggle: () => {
      if (!on) subs.setEnabled(true);
      setOpen(!(on && open));
    },
    close: () => setOpen(false),
    turnOff: () => {
      subs.setEnabled(false);
      setOpen(false);
    },
    enterFullscreen: () => {
      // iPhone sayfa öğelerini tam ekran yapamaz.
      if (document.fullscreenEnabled) return void stageRef.current?.requestFullscreen().catch(() => {});
      setOpen(false);
      setSpread(true);
    },
    leavePage: () => setSpread(false),
  };
}

type PanelState = ReturnType<typeof useSubtitlePanel>;

function CaptionIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M10.5 10.2a2 2 0 1 0 0 3.6M17 10.2a2 2 0 1 0 0 3.6" strokeLinecap="round" />
    </svg>
  );
}

/** Videonun üstüne bitişik çubuk; altyazının herkesin göreceği girişi. */
export function SubtitleBar({ subs, panel }: { subs: Subtitles; panel: PanelState }) {
  const language = SUBTITLE_LANGUAGES.find(([code]) => code === subs.prefs.lang)?.[1];
  return (
    <div className="mt-3 flex items-center gap-3 rounded-t-md border border-b-0 border-line bg-surface px-3 py-2">
      <button
        type="button"
        aria-expanded={panel.open}
        onClick={panel.toggle}
        className="inline-flex shrink-0 items-center gap-2 rounded-full bg-accent px-3.5 py-1.5 text-sm font-semibold text-accent-ink hover:brightness-110"
      >
        <CaptionIcon />
        {panel.on ? `Altyazı: ${language}` : "Altyazı ekle"}
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className={`h-3 w-3 transition-transform ${panel.open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M2 4.5 6 8.5 10 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <span className="min-w-0 truncate text-xs text-muted max-sm:hidden">
        {panel.open
          ? "Kayıyorsa duyduğun repliğe dokun"
          : panel.on
            ? "Kayıyorsa paneli aç, duyduğun repliğe dokun"
            : "Türkçe altyazı. Kayarsa tek dokunuşla eşitlenir"}
      </span>
      {panel.on ? (
        <button
          type="button"
          className={`${chip} ml-auto shrink-0`}
          title="Altyazı ayarlarına tam ekranda da ulaşırsın"
          onClick={panel.enterFullscreen}
        >
          Tam ekran
        </button>
      ) : null}
    </div>
  );
}

function PanelBody({ subs, panel }: { subs: Subtitles; panel: PanelState }) {
  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <strong className="mr-auto text-sm">Altyazı</strong>
        <button type="button" className={chip} onClick={panel.turnOff}>
          Altyazıyı kapat
        </button>
        <button type="button" className={chip} onClick={panel.close} aria-label="Altyazı panelini gizle">
          ✕
        </button>
      </div>
      <SubtitleControls subs={subs} />
      <p className="mt-4 text-xs text-muted">Çift altyazı görüyorsan oynatıcının kendi altyazısını (CC) kapat.</p>
    </>
  );
}

/** Telefonda videonun hemen altında açılan panel. */
export function SubtitleSheet({ subs, panel }: { subs: Subtitles; panel: PanelState }) {
  if (!panel.open || panel.docked) return null;
  return (
    <section aria-label="Altyazı" className="rounded-b-md border border-t-0 border-line bg-surface p-3">
      <PanelBody subs={subs} panel={panel} />
    </section>
  );
}

const floatingBox = "absolute right-3 top-1/2 flex -translate-y-1/2 flex-col items-end gap-3";
const floating =
  "inline-flex items-center gap-2 rounded-full bg-black/60 px-3 py-2 text-xs font-medium text-white opacity-50 transition-opacity hover:opacity-100 focus-visible:opacity-100";

/**
 * Kaynağın kendi tam ekranında yalnızca iframe görünür; sayfanın geri kalanı altta kalır.
 * Popover ise tarayıcının en üst katmanına, tam ekran öğesinin üzerine çizilir. Tarayıcılar
 * o durumda sayfanın düğmelerini tıklanamaz yaptığı için ayarlar yalnızca bizim tam ekranda.
 */
export function SubtitleOverlay({
  subs,
  panel,
  visible,
}: {
  subs: Subtitles;
  panel: PanelState;
  visible: boolean;
}) {
  const popover = useRef<HTMLDivElement>(null);
  const raised = visible && panel.on && panel.fullscreen === "source";
  useLayoutEffect(() => {
    const el = popover.current;
    if (!raised || !el?.showPopover) return;
    el.showPopover();
    return () => {
      if (el.isConnected && el.matches(":popover-open")) el.hidePopover();
    };
  }, [raised]);

  const page = panel.fullscreen === "page";
  const leave = page ? (
    <button type="button" onClick={panel.leavePage} className={floating}>
      Tam ekrandan çık
    </button>
  ) : null;
  // Altyazı kapatılsa da tam ekrandan çıkılabilmeli.
  if (!panel.on) return leave && <div className={floatingBox}>{leave}</div>;
  if (raised) {
    return (
      <div
        ref={popover}
        popover="manual"
        className="pointer-events-none fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 [container-type:size]"
      >
        <SubtitleText text={subs.frame.text} prefs={subs.prefs} />
      </div>
    );
  }
  const drawer = panel.open && panel.docked;
  return (
    <>
      {visible ? (
        <div
          className={`pointer-events-none absolute inset-y-0 left-0 [container-type:size] ${
            drawer ? (page ? "right-88" : "right-0 md:right-88") : "right-0"
          }`}
        >
          <SubtitleText text={subs.frame.text} prefs={subs.prefs} />
        </div>
      ) : null}
      {drawer ? (
        <section
          aria-label="Altyazı"
          className="absolute bottom-16 right-0 top-0 z-10 w-88 max-w-[92vw] overflow-y-auto overscroll-contain rounded-bl-md border-b border-l border-line bg-bg/95 p-3"
        >
          <PanelBody subs={subs} panel={panel} />
        </section>
      ) : page || panel.fullscreen === "stage" ? (
        <div className={floatingBox}>
          <button type="button" onClick={panel.toggle} className={floating}>
            <CaptionIcon /> Altyazı ayarı
          </button>
          {leave}
        </div>
      ) : null}
    </>
  );
}

const Line = memo(function Line({
  cue,
  index,
  active,
  onPick,
}: {
  cue: SubtitleCue;
  index: number;
  active: boolean;
  onPick: (cue: SubtitleCue) => void;
}) {
  return (
    <li data-line={index} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 36px" }}>
      <button
        type="button"
        onClick={() => onPick(cue)}
        aria-current={active || undefined}
        className={`flex w-full gap-3 rounded px-2 py-2 text-left text-sm ${
          active ? "bg-accent text-accent-ink" : "text-fg/85 hover:bg-surface-2"
        }`}
      >
        <span className={`shrink-0 pt-0.5 text-xs tabular-nums ${active ? "" : "text-muted"}`}>
          {clockLabel(cue.start)}
        </span>
        <span className="whitespace-pre-line">{cue.text}</span>
      </button>
    </li>
  );
});

function Lines({ subs }: { subs: Subtitles }) {
  const box = useRef<HTMLUListElement>(null);
  const [follow, setFollow] = useState(true);
  const [query, setQuery] = useState("");
  const { cues, syncLine, sync } = subs;
  const { line } = subs.frame;

  const needle = query.trim().toLocaleLowerCase("tr-TR");
  const rows = useMemo(
    () =>
      cues
        .map((cue, index) => ({ cue, index }))
        .filter(({ cue }) => !needle || cue.text.toLocaleLowerCase("tr-TR").includes(needle)),
    [cues, needle],
  );

  useEffect(() => {
    const list = box.current;
    if (!follow || needle || !list) return;
    const row = list.querySelector<HTMLElement>(`[data-line="${Math.max(0, line)}"]`);
    // Sayfayı değil yalnızca listeyi kaydır.
    if (row) list.scrollTop = row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2;
  }, [follow, line, needle, cues]);

  return (
    <div>
      <p className="text-xs leading-relaxed text-muted">
        <strong className="text-fg">Repliği duyduğun anda satırına dokun</strong>, altyazı o ana oturur. Film
        ilerledikçe yine kayıyorsa en az 5 dakika sonra bir satıra daha dokun; hız farkı da düzelir.
      </p>
      <div className="mt-2 flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Replik ara…"
          aria-label="Altyazıda replik ara"
          className={`${field} flex-1`}
        />
        <button
          type="button"
          aria-pressed={follow && !needle}
          onClick={() => {
            setQuery("");
            setFollow(true);
          }}
          className={follow && !needle ? chipOn : chip}
        >
          Takip et
        </button>
      </div>
      <ul
        ref={box}
        aria-label="Altyazı satırları"
        onWheel={() => setFollow(false)}
        onTouchMove={() => setFollow(false)}
        className="relative mt-2 h-64 overflow-y-auto overscroll-contain rounded-md border border-line bg-bg/60 p-1"
      >
        {rows.map(({ cue, index }) => (
          <Line key={index} cue={cue} index={index} active={index === line} onPick={syncLine} />
        ))}
        {!rows.length ? <li className="p-3 text-xs text-muted">Bu sözü içeren satır yok.</li> : null}
      </ul>
      <p className="sr-only" role="status">
        Altyazı kayması {offsetLabel(sync.offset)}
      </p>
    </div>
  );
}

function Choice<K extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: K;
  options: [K, string][];
  onChange: (value: K) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value as K)}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

const TRACKING = {
  auto: "Videoyu kendiliğinden izliyor",
  manual: "Elle takip: durdurur veya sararsan bir satıra yeniden dokun",
  waiting: "Videoyu başlat. Altyazı gelmezse duyduğun satıra dokun",
};

export function SubtitleControls({ subs }: { subs: Subtitles }) {
  const { prefs, status, options, file, fileError, sync, frame } = subs;
  const input = useRef<HTMLInputElement>(null);
  const moved = sync.offset !== 0 || sync.scale !== 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={field}
          aria-label="Altyazı dili"
          value={prefs.lang}
          onChange={(e) => setSubtitlePrefs({ lang: e.target.value })}
        >
          {SUBTITLE_LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        {options.length || file ? (
          <select
            className={`${field} max-w-full flex-1 basis-40`}
            aria-label="Altyazı dosyası"
            value={subs.selected}
            onChange={(e) => subs.select(e.target.value)}
          >
            {file ? <option value={file.id}>{file.name}</option> : null}
            {options.map((option, i) => (
              <option key={option.vttUrl} value={option.vttUrl}>
                {i + 1}. {option.label}
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" className={chip} onClick={() => input.current?.click()}>
          Dosya seç
        </button>
        <input
          ref={input}
          type="file"
          accept=".srt,.vtt,text/vtt"
          className="hidden"
          aria-label="Altyazı dosyası yükle"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) void subs.openFile(chosen);
          }}
        />
      </div>

      {fileError ? (
        <p role="alert" className="text-xs text-accent">
          {fileError}
        </p>
      ) : null}
      {status === "loading" ? <p className="text-xs text-muted">Altyazı aranıyor…</p> : null}
      {status === "empty" ? (
        <p className="text-xs text-muted">
          Bu dilde altyazı bulunamadı. Başka bir dil seçebilir veya kendi .srt dosyanı açabilirsin.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="text-xs text-muted">
          Altyazı alınamadı.{" "}
          <button type="button" className="text-accent underline" onClick={subs.retry}>
            Yeniden dene
          </button>
        </p>
      ) : null}

      {status === "ready" ? (
        <>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={chip} onClick={() => subs.move(-0.5)} title="Kısayol: G">
                Geç geliyor
              </button>
              <button type="button" className={chip} onClick={() => subs.move(-0.1)} aria-label="0,1 saniye öne al">
                −0,1
              </button>
              <output className="min-w-16 text-center text-sm font-semibold tabular-nums" data-testid="subtitle-offset">
                {offsetLabel(sync.offset)}
              </output>
              <button type="button" className={chip} onClick={() => subs.move(0.1)} aria-label="0,1 saniye geciktir">
                +0,1
              </button>
              <button type="button" className={chip} onClick={() => subs.move(0.5)} title="Kısayol: H">
                Erken geliyor
              </button>
              <button type="button" className={chip} disabled={!moved} onClick={subs.resetSync}>
                Sıfırla
              </button>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span
                aria-hidden
                className={`h-2 w-2 rounded-full ${frame.tracking === "waiting" ? "bg-muted" : "bg-good"}`}
              />
              {TRACKING[frame.tracking]}
              {sync.scale !== 1 ? " · Hız farkı düzeltildi" : ""}
              {frame.tracking === "manual" ? (
                <button type="button" className={chip} onClick={subs.toggleClock}>
                  {frame.playing ? "Altyazıyı durdur" : "Altyazıyı sürdür"}
                </button>
              ) : null}
            </p>
          </div>

          <Lines key={subs.selected} subs={subs} />

          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Choice
              label="Boyut"
              value={prefs.size}
              options={[["sm", "Küçük"], ["md", "Orta"], ["lg", "Büyük"], ["xl", "Çok büyük"]]}
              onChange={(size) => setSubtitlePrefs({ size })}
            />
            <Choice
              label="Renk"
              value={prefs.color}
              options={[["white", "Beyaz"], ["yellow", "Sarı"], ["cyan", "Mavi"]]}
              onChange={(color) => setSubtitlePrefs({ color })}
            />
            <Choice
              label="Zemin"
              value={prefs.background}
              options={[["none", "Yok"], ["soft", "Hafif"], ["dark", "Koyu"]]}
              onChange={(background) => setSubtitlePrefs({ background })}
            />
            <Choice
              label="Yer"
              value={prefs.position}
              options={[["low", "Altta"], ["mid", "Biraz yukarıda"], ["high", "Üstte"]]}
              onChange={(position) => setSubtitlePrefs({ position })}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
