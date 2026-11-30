import { Loader2, Radio, RefreshCw, Search, Tv } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { desktopApi, isTauriRuntime, type LiveChannel } from "@/lib/tauri-api";
import type { PlayRequest } from "./HlsPlayerModal";

interface LiveTvViewProps {
  onPlay: (req: PlayRequest) => void;
}

export function LiveTvView({ onPlay }: LiveTvViewProps) {
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("Tümü");

  const load = (force = false) => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    desktopApi
      .liveChannels(force)
      .then(setChannels)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(false);
  }, []);

  const groups = useMemo(() => {
    const set = new Set<string>(["Tümü"]);
    channels.forEach((c) => {
      if (c.group) set.add(c.group);
    });
    return Array.from(set);
  }, [channels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return channels.filter(
      (c) =>
        (group === "Tümü" || c.group === group) &&
        (!q || c.name.toLocaleLowerCase("tr-TR").includes(q)),
    );
  }, [channels, group, query]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Radio className="h-6 w-6 text-accent" />
          <h1 className="font-display text-4xl text-fg">Canlı TV</h1>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted hover:text-fg"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Yenile
        </button>
      </div>

      {!isTauriRuntime() ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-muted">
          Canlı TV akışları yerel Rust proxy’si üzerinden çalışır. Tauri masaüstü uygulamasını
          <code className="mx-1 rounded bg-surface-2 px-1.5 py-0.5 text-fg">npm run tauri:dev</code>
          ile başlattığınızda kanallar otomatik yüklenir.
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Kanal ara…"
                className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {groups.slice(0, 10).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroup(g)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    group === g
                      ? "bg-accent text-accent-ink"
                      : "border border-line bg-surface text-muted hover:text-fg"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-16 text-center text-muted">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filtered.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    onPlay({
                      title: ch.name,
                      directUrl: ch.url,
                      directLabel: ch.group || "Canlı TV",
                    })
                  }
                  className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-accent/60"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
                    {ch.logo ? (
                      <img src={ch.logo} alt={ch.name} className="h-9 w-9 object-contain" />
                    ) : (
                      <Tv className="h-5 w-5 text-muted" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-fg group-hover:text-accent">
                      {ch.name}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {ch.group || "Genel"} {ch.quality ? `· ${ch.quality}` : ""}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
