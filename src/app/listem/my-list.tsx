"use client";

import Link from "next/link";
import { extraWatchMinutes } from "../../../shared/activity";
import { LIST_SORT_LABEL, sortListItems, type ListSort } from "../../../shared/list-sort";
import { useRef, useState } from "react";
import { ViewSwitch } from "@/components/view-switch";
import { Charts } from "./charts";
import { Recommendations } from "./recommendations";
import { GistBackup } from "./gist-backup";
import { CollectionActions } from "@/components/collections";
import { WatchLogButton } from "@/components/watch-log";
import { ReviewButton } from "@/components/review";
import { PosterCard } from "@/components/poster-card";
import { TvProgress } from "@/components/tracker-controls";
import {
  STATUS_LABEL,
  collections,
  itemKey,
  toggleCollection,
  exportData,
  parseBackup,
  restoreBackup,
  undoRestore,
  requestRemoval,
  setStatus,
  useTracker,
  type Status,
  type TrackerState,
} from "@/lib/tracker";

const VIEWS = { list: "Listem", recommendations: "Bana özel öner", charts: "Grafikler" };
const TABS: (Status | "all")[] = ["all", "watching", "plan", "done"];

function formatHours(min: number) {
  const h = Math.round(min / 60);
  if (h < 48) return `${h} saat`;
  const d = Math.floor(h / 24);
  return `${d} gün ${h % 24} saat`;
}

function Stats() {
  const { list, watched, watchEvents } = useTracker();
  const items = Object.values(list);
  if (!items.length && !Object.keys(watched).length) return null;

  let episodes = 0;
  let minutes = extraWatchMinutes(list, watched, watchEvents);
  for (const [k, eps] of Object.entries(watched)) {
    episodes += eps.length;
    minutes += eps.length * (list[k]?.runtime ?? 45);
  }
  const movies = items.filter((i) => i.type === "movie" && i.status === "done");
  minutes += movies.reduce((n, m) => n + (m.runtime ?? 110), 0);
  const finishedShows = items.filter((i) => i.type !== "movie" && i.status === "done").length;

  const tiles = [
    { label: "İzlenen bölüm", value: episodes.toLocaleString("tr-TR") },
    { label: "Biten dizi", value: finishedShows },
    { label: "İzlenen film", value: movies.length },
    { label: "Ekran süresi (tahmini)", value: formatHours(minutes) },
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-md border border-line bg-surface/60 p-4">
          <dt className="text-xs text-muted">{t.label}</dt>
          <dd className="mt-1 font-display text-3xl tabular-nums">{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}
const TAB_LABEL = { ...STATUS_LABEL, all: "Tümü" };

function searchKey(value: string) {
  return value.toLocaleLowerCase("tr-TR").replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
}

export function MyList() {
  const [view, setView] = useState<keyof typeof VIEWS>("list");
  const tracker = useTracker();
  return (
    <>
      <ViewSwitch label="Liste görünümü" options={VIEWS} value={view} onChange={setView} />
      {view !== "recommendations" && <Stats />}
      {view === "recommendations" && <Recommendations />}
      {view === "charts" && <Charts {...tracker} />}
      {view === "list" && <SavedTitles />}
      <BackupControls />
    </>
  );
}

function SavedTitles() {
  const tracker = useTracker();
  const { list } = tracker;
  const [tab, setTab] = useState<Status | "all">("all");
  const [collectionId, setCollectionId] = useState("");
  const groups = collections(tracker);
  const group = groups.find((entry) => entry.id === collectionId);
  const members = group && new Set(group.items);
  const [typeFilter, setTypeFilter] = useState<"all" | "movie" | "tv">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ListSort>("recent");
  const term = searchKey(query.trim());
  const items = sortListItems(Object.values(list)
    .filter((item) => !members || members.has(itemKey(item.type, item.id)))
    .filter((item) => typeFilter === "all" || (typeFilter === "tv" ? item.type !== "movie" : item.type === "movie"))
    .filter((item) => !term || searchKey(item.title).includes(term)), sort);
  const counts = {
    all: items.length,
    plan: items.filter((i) => i.status === "plan").length,
    watching: items.filter((i) => i.status === "watching").length,
    done: items.filter((i) => i.status === "done").length,
  };
  const shown = items.filter((i) => tab === "all" || i.status === tab);

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <select aria-label="Liste seç" value={group?.id ?? ""}
          onChange={(event) => {
            setCollectionId(event.target.value);
            setTab("all");
          }}
          className="h-11 min-w-0 flex-1 basis-32 rounded-md border border-line bg-surface px-3 text-sm sm:max-w-xs">
          <option value="">Tüm listem</option>
          {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <CollectionActions />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="scroll-row flex w-full gap-2 overflow-x-auto py-1 lg:w-auto">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={
                tab === t
                  ? "shrink-0 rounded-full bg-fg px-4 py-1.5 text-sm font-medium text-bg"
                  : "shrink-0 rounded-full border border-line px-4 py-1.5 text-sm text-muted hover:text-fg"
              }
            >
              {TAB_LABEL[t]}{" "}
              <span className="tabular-nums opacity-60">{counts[t]}</span>
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Listemde ara"
          aria-label="Listemde ara"
          className="h-11 min-w-0 flex-1 basis-32 rounded-lg border border-line bg-surface px-3 text-base sm:text-sm"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
          aria-label="Türe göre filtrele"
          className="ml-auto h-11 rounded-lg border border-line bg-surface px-3 text-sm"
        >
          <option value="all">Dizi + Film</option>
          <option value="tv">Sadece dizi</option>
          <option value="movie">Sadece film</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as ListSort)}
          aria-label="Sırala"
          className="h-11 rounded-lg border border-line bg-surface px-3 text-sm"
        >
          {(Object.keys(LIST_SORT_LABEL) as ListSort[]).map((key) => (
            <option key={key} value={key}>{LIST_SORT_LABEL[key]}</option>
          ))}
        </select>
      </div>

      {shown.length === 0 && (term || typeFilter !== "all") ? (
        <div className="mt-8 rounded-md border border-dashed border-line p-8 text-center">
          <p role="status">Bu sekmede eşleşen içerik yok.</p>
          <button type="button" className="mt-3 underline" onClick={() => {
            setQuery("");
            setTypeFilter("all");
          }}>Filtreleri temizle</button>
        </div>
      ) : shown.length === 0 && group ? (
        <div className="mt-8 rounded-md border border-dashed border-line p-8 text-center">
          <p className="text-lg">Bu seçimde içerik yok.</p>
          <p className="mt-1 text-sm text-muted">Afişlerdeki kalple favorilerini seçebilir, liste simgesiyle yapımları gruplandırabilirsin.</p>
          <button type="button" className="mt-4 underline" onClick={() => {
            setCollectionId("");
            setTab("all");
          }}>Tüm listemi göster</button>
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-8 rounded-md border border-dashed border-line p-10 text-center">
          <p className="text-lg">Burada henüz bir şey yok.</p>
          <p className="mt-1 text-sm text-muted">
            Bir dizi ya da film aç, &quot;İzleyeceğim&quot; veya
            &quot;İzliyorum&quot; butonuna bas.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-ink"
          >
            Keşfetmeye başla
          </Link>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((i) => (
            <li key={`${i.type}-${i.id}`} className="flex flex-col">
              <div className="relative">
                <PosterCard item={i} />
                <div className="absolute top-1.5 right-1.5 z-20 flex gap-1 classic:top-10">
                  <CollectionActions card={i} compact />
                </div>
              </div>
              {i.type !== "movie" && i.totalEpisodes ? (
                <TvProgress card={i} total={i.totalEpisodes} className="mt-2" />
              ) : null}
              <div className="mt-2 flex items-center gap-1">
                <select
                  value={i.status}
                  onChange={(e) => setStatus(i, e.target.value as Status)}
                  aria-label={`${i.title} durumu`}
                  className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs"
                >
                  {(["plan", "watching", "done"] as Status[]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => group ? toggleCollection(group.id, i) : requestRemoval(i)}
                  aria-label={group ? `${i.title} sadece bu listeden çıkar` : `${i.title} listeden çıkar`}
                  title={group ? "Sadece bu listeden çıkar" : "Listemden çıkar"}
                  className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-red-400 hover:text-red-400"
                >
                  ✕
                </button>
              </div>
              <ReviewButton card={i} compact />
              <WatchLogButton card={i} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function BackupControls() {
  const tracker = useTracker();
  const [preview, setPreview] = useState<TrackerState | null>(null);
  const [restore, setRestore] = useState<ReturnType<typeof restoreBackup>>(null);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function download() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mozkantracker-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function upload(file: File) {
    setReading(true);
    setPreview(null);
    setMsg(null);
    try {
      setPreview(parseBackup(await file.text()));
    } catch {
      setMsg("Dosya okunamadı. Geçerli bir yedek dosyası seç.");
    } finally {
      setReading(false);
    }
  }

  function applyBackup(mode: "merge" | "replace") {
    if (!preview) return;
    if (mode === "replace" && !window.confirm(
      "Listen, izlenen bölümler ve yedekte bulunan izleme geçmişi, oynatma konumları ile özel listeler değiştirilecek. Devam edilsin mi?",
    )) return;
    const result = restoreBackup(preview, mode);
    if (!result) {
      setMsg("Yedek kaydedilemedi. Mevcut listen korundu.");
      return;
    }
    setRestore(result);
    setPreview(null);
    setMsg(mode === "merge" ? "Listeler birleştirildi." : "Liste yedekten yüklendi.");
  }

  return (
    <div className="mt-12 flex flex-wrap items-center gap-3 border-t border-line pt-6 text-sm">
      <button
        type="button"
        onClick={download}
        className="rounded-lg border border-line px-4 py-2 hover:border-fg/60"
      >
        Yedeği indir (JSON)
      </button>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={reading}
        className="rounded-lg border border-line px-4 py-2 hover:border-fg/60"
      >
        Yedekten geri yükle
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      <GistBackup
        onIncoming={(json) => {
          setMsg(null);
          try {
            setPreview(parseBackup(json));
          } catch {
            throw new Error("Gist'teki dosya geçerli bir mozkantracker yedeği değil.");
          }
        }}
      />
      {preview && (
        <div className="basis-full space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-bold">Yedek önizlemesi</h2>
          <p>
            {Object.keys(preview.list).length} içerik · {Object.values(preview.watched)
              .reduce((count, episodes) => count + episodes.length, 0)} izlenen bölüm
          </p>
          <p className="text-muted">
            Birleştirirken en son güncellenen durum ve iki listedeki izlenen bölümler korunur.
            Masaüstü notların, puanların ve özel listelerin yedekte korunur.
          </p>
          <p>{preview.watchEvents?.length ?? 0} ek izleme kaydı</p>
          <p>{Object.keys(preview.progress ?? {}).length} oynatma konumu · {preview.customLists?.length ?? 0} özel liste</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="rounded-lg bg-fg px-4 py-2 font-medium text-bg"
              onClick={() => applyBackup("merge")}>Listemle birleştir</button>
            <button type="button" className="text-red-400 underline"
              onClick={() => applyBackup("replace")}>Listemi değiştir</button>
            <button type="button" onClick={() => setPreview(null)}>Vazgeç</button>
          </div>
        </div>
      )}
      <span role="status" className="text-muted">{reading ? "Yedek okunuyor…" : msg}</span>
      {!preview && restore?.after === tracker && (
        <button type="button" className="underline" onClick={() => {
          setMsg(undoRestore(restore) ? "İçe aktarma geri alındı." : "İşlem geri alınamadı.");
        }}>
          İçe aktarmayı geri al
        </button>
      )}
    </div>
  );
}
