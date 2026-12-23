import { Dices, Download, FileSpreadsheet, FolderPlus, Heart, Loader2, Pencil, Search, Trash2, Upload, Wifi } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { LIST_SORT_LABEL, sortListItems, type ListSort } from "../../../shared/list-sort";
import { exportTrackerCsv, importExternalEntries, importSummary, parseExternalFiles, readExternalFiles } from "@/lib/external-import";
import { useT } from "@/lib/i18n";
import { readProfileFile } from "@/lib/profiles";
import { shareFile } from "@/lib/ios";
import { desktopApi, isIOS, isTauriRuntime } from "@/lib/tauri-api";
import { mediaGridClass, useCardDensity } from "@/lib/theme";
import type { TmdbCard } from "@/lib/tmdb";
import {
  FAVORITES_LIST_ID,
  STATUS_LABEL,
  createCustomList,
  deleteCustomList,
  renameCustomList,
  resetLetterboxdImport,
  exportTrackerJson,
  importTrackerJson,
  useTracker,
  type WatchStatus,
} from "@/lib/tracker";
import { MediaCard } from "./MediaCard";
import { TransferModal } from "./TransferModal";

interface MyListViewProps {
  onSelectMedia: (item: TmdbCard) => void;
  onOpenRoulette?: () => void;
}

function formatDuration(minutes: number): string {
  const h = Math.round(minutes / 60);
  if (h < 48) return `${h} saat`;
  return `${Math.floor(h / 24)} gün ${h % 24} saat`;
}

export function MyListView({ onSelectMedia, onOpenRoulette }: MyListViewProps) {
  const t = useT();
  const density = useCardDensity();
  const tracker = useTracker();
  const [tab, setTab] = useState<string>("watching");
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "movie" | "tv">("all");
  const [sortBy, setSortBy] = useState<ListSort>("recent");
  const [newListName, setNewListName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string; error?: string } | null>(null);
  const submitRename = () => {
    if (!renaming) return;
    try {
      renameCustomList(renaming.id, renaming.name);
      setRenaming(null);
    } catch (error) {
      setRenaming({ ...renaming, error: error instanceof Error ? error.message : String(error) });
    }
  };
  const [notice, setNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [transferOpen, setTransferOpen] = useState(false);
  const [importingExternal, setImportingExternal] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const externalFileRef = useRef<HTMLInputElement>(null);

  const allItems = Object.values(tracker.list).sort((a, b) => b.updatedAt - a.updatedAt);

  let totalEpisodes = 0;
  let totalMinutes = 0;
  for (const [k, eps] of Object.entries(tracker.watched)) {
    if (k.startsWith("tvm:")) continue;
    totalEpisodes += eps.length;
    totalMinutes += eps.length * (tracker.list[k]?.runtime ?? 45);
  }
  const finishedMovies = allItems.filter((i) => i.type === "movie" && i.status === "done");
  totalMinutes += finishedMovies.reduce((acc, m) => acc + (m.runtime ?? 110), 0);
  const finishedShows = allItems.filter((i) => i.type === "tv" && i.status === "done").length;

  const isStatusTab = tab === "watching" || tab === "plan" || tab === "done" || tab === "all";
  const selectedCustomList = tracker.customLists.find((l) => l.id === tab);

  const shown = useMemo(() => {
    const base = isStatusTab
      ? allItems.filter((i) => tab === "all" || i.status === (tab as WatchStatus))
      : (selectedCustomList?.items ?? [])
          .map((k) => tracker.list[k])
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const q = searchText.trim().toLocaleLowerCase("tr-TR");
    const filtered = base.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLocaleLowerCase("tr-TR").includes(q) ||
        (item.originalTitle?.toLocaleLowerCase("tr-TR").includes(q) ?? false)
      );
    });

    return sortListItems(filtered, sortBy);
  }, [isStatusTab, allItems, tab, selectedCustomList, tracker.list, searchText, typeFilter, sortBy]);

  const saveOrDownload = async (filename: string, content: string, mime: string, downloadedMsg: string) => {
    if (isIOS() && isTauriRuntime()) {
      // Paylaşım sayfası dokunuşun içinde açılmalı: kaydetmeyi beklemeden başlat.
      void shareFile(filename, content, mime);
      try {
        await desktopApi.saveBackup(filename, content);
        setNotice(`${filename} kaydedildi: Dosyalar → Bu iPhone'da → mozkantracker`);
      } catch (e) {
        setNotice(`Dosya kaydedilemedi: ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    if (isTauriRuntime()) {
      try {
        const savedPath = await desktopApi.saveBackup(filename, content);
        setNotice(`Dosya kaydedildi: ${savedPath}`);
        return;
      } catch {
        // Masaüstü klasörüne yazılamazsa tarayıcı indirmesine düş
      }
    }
    const blob = new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    setNotice(downloadedMsg);
  };

  const handleExport = async () => {
    const filename = `mozkantracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    await saveOrDownload(filename, exportTrackerJson(), "application/json", "Yedek dosyası indirildi.");
  };

  const handleExportCsv = async () => {
    const filename = `mozkantracker-list-${new Date().toISOString().slice(0, 10)}.csv`;
    await saveOrDownload(filename, exportTrackerCsv(tracker), "text/csv;charset=utf-8", "CSV dosyası indirildi.");
  };

  const handleExternalImport = async (files: File[]) => {
    setImportError(null);
    setNotice(null);
    setImportingExternal(true);
    try {
      const entries = parseExternalFiles(await readExternalFiles(files));
      if (entries.length === 0) {
        setImportError("Dosyada içe aktarılabilir film veya dizi bulunamadı.");
        return;
      }
      const result = await importExternalEntries(entries, setNotice);
      setNotice(importSummary(result));
    } catch (err) {
      setNotice(null);
      setImportError(err instanceof Error ? err.message : "Dış liste içe aktarılamadı.");
    } finally {
      setImportingExternal(false);
    }
  };

  const handleLetterboxdReset = () => {
    setImportError(null);
    setNotice(null);
    const count = Object.values(tracker.list).filter((item) => item.importedFrom === "letterboxd").length;
    if (!count) {
      setNotice("Letterboxd'dan geldiği bilinen kayıt yok. Eski sürümle aktardıysan ZIP dosyanı bir kez yeniden seç, sonra sıfırla.");
      return;
    }
    if (!window.confirm(
      `Letterboxd'dan gelen ${count} yapım silinsin mi?\nPuanları, notları, izleme geçmişi ve favori/liste kayıtları da silinir. Bu işlem geri alınamaz.`,
    )) return;
    setNotice(`Letterboxd'dan gelen ${resetLetterboxdImport()} yapım silindi.`);
  };

  const handleImport = async (file: File) => {
    setImportError(null);
    setNotice(null);
    try {
      const count = importTrackerJson(await readProfileFile(file), importMode);
      setNotice(
        importMode === "merge"
          ? `${count} içerik mevcut listeyle birleştirildi.`
          : `${count} içerik başarıyla geri yüklendi.`,
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Geçersiz yedek dosyası.");
    }
  };

  return (
    <div className="px-gutter py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-fg">{t.listTitle}</h1>
          <p className="mt-1 text-xs text-muted">
            Web sürümündeki JSON yedeklerini buraya doğrudan aktarabilirsiniz.
            {Object.keys(tracker.webShows ?? {}).length > 0 && (
              <> {Object.keys(tracker.webShows ?? {}).length} TVmaze kaydı yedekte korunur ve yalnızca web sürümünde görünür.</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenRoulette && allItems.length > 0 && (
            <button
              type="button"
              onClick={onOpenRoulette}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
            >
              <Dices className="h-3.5 w-3.5" /> Ne İzlesem?
            </button>
          )}
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-medium text-accent hover:bg-accent/20"
          >
            <Wifi className="h-3.5 w-3.5" /> Wi-Fi ile Aktar
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg hover:border-accent/50"
          >
            <Download className="h-3.5 w-3.5" /> JSON İndir
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg hover:border-accent/50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV İndir
          </button>
          <button
            type="button"
            disabled={importingExternal}
            title="Letterboxd'dan indirdiğin ZIP dosyasını açmadan seç"
            onClick={() => externalFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg hover:border-accent/50 disabled:opacity-50"
          >
            {importingExternal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}{" "}
            Letterboxd / Trakt
          </button>
          <button
            type="button"
            disabled={importingExternal}
            title="Letterboxd'dan gelen bütün kayıtları sil"
            onClick={handleLetterboxdReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg hover:border-danger/60 hover:text-danger disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" /> Letterboxd&apos;u Sıfırla
          </button>
          <select
            value={importMode}
            onChange={(e) => setImportMode(e.target.value as "merge" | "replace")}
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            title="Yedek yükleme modu"
          >
            <option value="merge">Birleştir</option>
            <option value="replace">Üzerine Yaz</option>
          </select>
          <button
            type="button"
            disabled={importingExternal}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg hover:border-accent/50"
          >
            <Upload className="h-3.5 w-3.5" /> Yedek Yükle
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = "";
            }}
          />
          <input
            ref={externalFileRef}
            type="file"
            accept=".zip,.csv,.json,application/zip,text/csv,application/json"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (files.length) void handleExternalImport(files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {notice && (
        <p className="mt-3 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-accent">
          {notice}
        </p>
      )}
      {importError && (
        <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
          {importError}
        </p>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "İzlenen Bölüm", value: totalEpisodes.toLocaleString("tr-TR") },
          { label: "Biten Dizi", value: finishedShows },
          { label: "İzlenen Film", value: finishedMovies.length },
          { label: "Ekran Süresi", value: formatDuration(totalMinutes) },
        ].map((tile) => (
          <div key={tile.label} className="rounded-md border border-line bg-surface p-4">
            <dt className="text-xs text-muted">{tile.label}</dt>
            <dd className="mt-1 font-display text-3xl text-fg">{tile.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {(["watching", "plan", "done", "all"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === t
                ? "bg-accent text-accent-ink"
                : "border border-line bg-surface text-muted hover:text-fg"
            }`}
          >
            {t === "all" ? "Tümü" : STATUS_LABEL[t]}
          </button>
        ))}

        <span className="mx-1 h-4 w-px bg-line" />

        {tracker.customLists.map((cl) => (
          <div key={cl.id} className="inline-flex items-center">
            {renaming?.id === cl.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitRename();
                }}
                className="relative"
              >
                <input
                  autoFocus
                  value={renaming.name}
                  maxLength={60}
                  onChange={(e) => setRenaming({ id: cl.id, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={() => setRenaming(null)}
                  aria-label="Liste adı"
                  aria-invalid={Boolean(renaming.error)}
                  className={`w-36 rounded-lg border bg-surface px-2.5 py-1.5 text-xs text-fg focus:outline-none ${
                    renaming.error ? "border-danger" : "border-accent"
                  }`}
                />
                {renaming.error && (
                  <p role="alert" className="absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded bg-surface-2 px-2 py-1 text-[11px] text-danger shadow">
                    {renaming.error}
                  </p>
                )}
              </form>
            ) : (
            <button
              type="button"
              onClick={() => setTab(cl.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === cl.id
                  ? "bg-accent text-accent-ink"
                  : "border border-line bg-surface text-muted hover:text-fg"
              }`}
            >
              {cl.id === FAVORITES_LIST_ID && <Heart className="h-3 w-3 fill-current" />}
              {cl.name} ({cl.items.length})
            </button>
            )}
            {cl.id !== FAVORITES_LIST_ID && renaming?.id !== cl.id && (
              <button
                type="button"
                onClick={() => setRenaming({ id: cl.id, name: cl.name })}
                className="ml-1.5 text-muted hover:text-fg"
                title="Listeyi yeniden adlandır"
                aria-label={`${cl.name} listesini yeniden adlandır`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {cl.id !== FAVORITES_LIST_ID && renaming?.id !== cl.id && (
              <button
                type="button"
                onClick={() => {
                  deleteCustomList(cl.id);
                  if (tab === cl.id) setTab("watching");
                }}
                className="ml-1 text-muted hover:text-danger"
                title="Listeyi sil"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newListName.trim()) return;
            createCustomList(newListName);
            setNewListName("");
          }}
          className="ml-auto flex items-center gap-1.5"
        >
          <input
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="Yeni liste adı…"
            className="w-36 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-fg hover:border-accent"
          >
            <FolderPlus className="h-3.5 w-3.5" /> Oluştur
          </button>
        </form>
      </div>

      {allItems.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Listemde ara…"
              className="w-full rounded-md border border-line bg-surface py-1.5 pl-8 pr-3 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex rounded-md border border-line bg-surface p-0.5 text-xs">
            {(
              [
                ["all", "Tümü"],
                ["movie", "Film"],
                ["tv", "Dizi"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`rounded-lg px-2.5 py-1 font-medium ${
                  typeFilter === k ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ListSort)}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
          >
            {(Object.keys(LIST_SORT_LABEL) as ListSort[]).map((key) => (
              <option key={key} value={key}>{LIST_SORT_LABEL[key]}</option>
            ))}
          </select>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="mt-12 rounded-md border border-dashed border-line p-12 text-center text-sm text-muted">
          Bu listede henüz içerik yok.
        </div>
      ) : (
        <div className={`mt-6 ${mediaGridClass(density)}`}>
          {shown.map((item) => {
            const watchedCount = tracker.watched[`${item.type}:${item.id}`]?.length ?? 0;
            const sub =
              item.type === "tv" && item.totalEpisodes
                ? `${watchedCount}/${item.totalEpisodes} bölüm`
                : item.year;
            return (
              <MediaCard
                key={`${item.type}:${item.id}`}
                item={item}
                subtitle={sub}
                onSelect={onSelectMedia}
              />
            );
          })}
        </div>
      )}

      {transferOpen && (
        <TransferModal
          onClose={() => setTransferOpen(false)}
          onImported={(count) => setNotice(`${count} içerik Wi-Fi ile aktarıldı.`)}
        />
      )}
    </div>
  );
}
