import { strFromU8, unzipSync } from "fflate";
import { tmdbSearch, type TmdbMediaType } from "./tmdb";
import { activeProfileId } from "./profiles";
import { mergeImportedItems, type ImportedItem, type TrackerState, type WatchStatus } from "./tracker";

export interface ExternalEntry {
  tmdbId?: number;
  type: TmdbMediaType;
  title: string;
  year?: string;
  status: WatchStatus;
  userRating?: number;
  note?: string;
  watchedDates?: string[];
  liked?: boolean;
  /** Kaynak bu yapımın izlenmediğini söylüyor (izleme listesi). */
  unwatched?: boolean;
  importedFrom?: "letterboxd";
}

export interface ExternalFile {
  /** ZIP içindeyse klasörüyle birlikte: likes/films.csv */
  name: string;
  text: string;
}

const MAX_CSV_BYTES = 20_000_000;

/** Seçilen dosyaları okur; Letterboxd ZIP'inin içindeki CSV'leri açar. */
export async function readExternalFiles(files: File[]): Promise<ExternalFile[]> {
  const profile = activeProfileId();
  const out: ExternalFile[] = [];
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) {
      out.push({ name: file.name, text: await file.text() });
      continue;
    }
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (entry) => /\.csv$/i.test(entry.name) && entry.originalSize <= MAX_CSV_BYTES,
      });
    } catch {
      throw new Error("ZIP dosyası açılamadı. Letterboxd'dan yeniden indirip dene.");
    }
    for (const [name, data] of Object.entries(entries)) out.push({ name, text: strFromU8(data) });
  }
  if (profile !== activeProfileId()) throw new Error("Profil değiştiği için aktarım iptal edildi.");
  return out;
}

function escapeCsvCell(val: string | number | undefined): string {
  const str = val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTrackerCsv(state: TrackerState): string {
  const header = "tmdbID,Type,Title,Year,Status,Rating10,WatchedDate,Review";
  const rows = Object.values(state.list)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((item) =>
      [
        item.id,
        item.type,
        item.originalTitle || item.title,
        item.year ?? "",
        item.status,
        item.userRating ?? "",
        new Date(item.updatedAt).toISOString().slice(0, 10),
        item.note ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  return [header, ...rows].join("\n");
}

export function parseCsvRows(raw: string): Record<string, string>[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = (cols[idx] ?? "").trim();
    });
    return record;
  });
}

function normalizeRating10(raw: string | number | undefined, maxScale: 5 | 10): number | undefined {
  const num = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const scaled = maxScale === 5 ? Math.round(num * 2) : Math.round(num);
  return Math.min(10, Math.max(1, scaled));
}

export function parseExternalCollection(raw: string, filename = ""): ExternalEntry[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (filename.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as unknown;
    const list = Array.isArray(parsed) ? parsed : [];
    const out: ExternalEntry[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const media = (obj.movie ?? obj.show) as Record<string, unknown> | undefined;
      if (!media || typeof media.title !== "string") continue;
      const ids = (media.ids ?? {}) as Record<string, unknown>;
      const tmdbId =
        typeof ids.tmdb === "number" && Number.isSafeInteger(ids.tmdb) && ids.tmdb > 0 ? ids.tmdb : undefined;
      out.push({
        tmdbId,
        type: obj.show ? "tv" : "movie",
        title: media.title,
        year: typeof media.year === "number" ? String(media.year) : undefined,
        // Trakt izleme listesi: yalnızca listeye eklenme tarihi var, izleme ya da puan yok.
        status: obj.listed_at && !obj.rating && !obj.watched_at && !obj.last_watched_at ? "plan" : "done",
        userRating: normalizeRating10(obj.rating as number | undefined, 10),
      });
    }
    return out;
  }

  const rows = parseCsvRows(trimmed);
  const out: ExternalEntry[] = [];
  for (const r of rows) {
    const title = r.Title || r.Name || r.title || r.name;
    if (!title) continue;
    const rawId = Number(r.tmdbID || r.tmdbId || r.TMDB);
    const tmdbId = Number.isInteger(rawId) && rawId > 0 ? rawId : undefined;
    const rawType = (r.Type || r.type || "").toLowerCase();
    const type: TmdbMediaType = rawType === "tv" || rawType === "series" ? "tv" : "movie";
    const statusRaw = (r.Status || r.status || "").toLowerCase();
    const status: WatchStatus =
      statusRaw === "plan" || statusRaw === "watching" || statusRaw === "done"
        ? statusRaw
        : "done";

    const userRating = r.Rating10
      ? normalizeRating10(r.Rating10, 10)
      : normalizeRating10(r.Rating, 5);

    out.push({
      tmdbId,
      type,
      title,
      year: r.Year || r.year || undefined,
      status,
      userRating,
      note: r.Review || r.review || undefined,
    });
  }
  return out;
}

type LetterboxdKind = "watched" | "watchlist" | "likes";

// watched.csv, watchlist.csv ve likes/films.csv aynı sütunları taşır; ne oldukları
// yalnızca dosya adından anlaşılır.
function letterboxdKind(name: string, columns: Record<string, string>): LetterboxdKind {
  const path = name.toLowerCase();
  if (path.includes("watchlist")) return "watchlist";
  if ("Rating" in columns || "Watched Date" in columns || path.includes("watched")) return "watched";
  if (/(^|\/)(likes\/)?films\b/.test(path)) return "likes";
  throw new Error(
    `"${name}" dosyasının izlenenler mi yoksa izleme listesi mi olduğu anlaşılamadı. Letterboxd'dan indirdiğin ZIP dosyasını olduğu gibi seç.`,
  );
}

/** Seçilen dosyaları tek listede birleştirir; Letterboxd dosyaları film başına tek kayda iner. */
export function parseExternalFiles(files: ExternalFile[]): ExternalEntry[] {
  const other: ExternalEntry[] = [];
  const films = new Map<string, ExternalEntry>();
  let hasWatchedFile = false;
  // ratings.csv güncel puandır; günlükteki eski puanların üzerine en son yazılsın.
  const ordered = files
    .filter(({ name }) => !/(^|\/)(deleted|orphaned)\//i.test(name))
    .sort((a, b) => Number(/ratings/i.test(a.name)) - Number(/ratings/i.test(b.name)));

  for (const { name, text } of ordered) {
    const rows = /\.json$/i.test(name) ? [] : parseCsvRows(text);
    if (!rows.length || !("Letterboxd URI" in rows[0]) || !("Name" in rows[0])) {
      other.push(...parseExternalCollection(text, name));
      continue;
    }
    const kind = letterboxdKind(name, rows[0]);
    if (/(^|\/)watched\b/i.test(name)) hasWatchedFile = true;
    for (const row of rows) {
      if (!row.Name) continue;
      const key = `${row.Name.toLowerCase()}|${row.Year}`;
      const film = films.get(key) ?? { type: "movie", title: row.Name, year: row.Year || undefined, status: "plan", importedFrom: "letterboxd" };
      films.set(key, film);
      if (kind === "watchlist") film.unwatched = true;
      if (kind === "likes") film.liked = true;
      if (kind !== "watched") continue;
      film.status = "done";
      film.userRating = normalizeRating10(row.Rating, 5) ?? film.userRating;
      film.note = row.Review || film.note;
      if (row["Watched Date"]) film.watchedDates = [...(film.watchedDates ?? []), row["Watched Date"]];
    }
  }
  for (const film of films.values()) {
    film.unwatched = film.status === "plan" && (film.unwatched || hasWatchedFile);
  }
  return [...films.values(), ...other];
}

const sameTitle = (a: string | undefined, b: string) => a?.toLocaleLowerCase("en") === b.toLocaleLowerCase("en");

async function resolveEntry(entry: ExternalEntry): Promise<ImportedItem | null> {
  let id = entry.tmdbId;
  let title = entry.title;
  let poster: string | null = null;
  let rating: number | undefined;
  if (!id) {
    const hits = await tmdbSearch(entry.title);
    const typed = hits.filter((hit) => hit.type === entry.type);
    const named = typed.filter((hit) => sameTitle(hit.title, entry.title) || sameTitle(hit.originalTitle, entry.title));
    const inYear = (hit: (typeof hits)[number]) => !entry.year || hit.year === entry.year;
    // Festival ve vizyon yılı kaynaklar arasında bir yıl kayabiliyor; bunu yalnızca ad birebir aynıysa kabul et.
    const match = named.find(inYear) ?? typed.find(inYear) ??
      named.find((hit) => Math.abs(Number(hit.year) - Number(entry.year)) === 1);
    if (!match) return null;
    ({ id, title, poster, rating } = match);
  }
  const now = Date.now();
  return {
    id, type: entry.type, title, year: entry.year, poster, rating,
    status: entry.status, userRating: entry.userRating, note: entry.note?.trim() || undefined,
    watchedDates: entry.watchedDates, liked: entry.liked, unwatched: entry.unwatched,
    importedFrom: entry.importedFrom,
    addedAt: now, updatedAt: now,
  };
}

export interface ImportResult {
  imported: number;
  updated: number;
  /** Zaten listede ve değişmesi gerekmeyen kayıtlar. */
  skipped: number;
  unmatched: string[];
  failed: number;
}

export function importSummary({ imported, updated, skipped, unmatched, failed }: ImportResult): string {
  return [
    `${imported} içerik eklendi.`,
    updated && `${updated} kayıt güncellendi.`,
    skipped && `${skipped} kayıt zaten günceldi.`,
    unmatched.length &&
      `${unmatched.length} yapım bulunamadı: ${unmatched.slice(0, 5).join(", ")}${unmatched.length > 5 ? "…" : ""}.`,
    failed && `${failed} sorgu başarısız oldu; dosyayı yeniden seçerek tamamlayabilirsin.`,
  ].filter(Boolean).join(" ");
}

export async function importExternalEntries(
  entries: ExternalEntry[],
  onProgress?: (message: string) => void,
): Promise<ImportResult> {
  const profile = activeProfileId();
  const checkProfile = () => {
    if (profile !== activeProfileId()) {
      throw new Error("Profil değiştiği için aktarım iptal edildi.");
    }
  };
  const resolved: ImportedItem[] = [];
  const unmatched: string[] = [];
  let failed = 0;
  for (let i = 0; i < entries.length; i += 5) {
    checkProfile();
    const batch = entries.slice(i, i + 5);
    let results = await Promise.allSettled(batch.map(resolveEntry));
    // The shared TMDB proxy has a one-minute rate limit window.
    if (results.some((result) => result.status === "rejected" && /\b429\b/.test(String(result.reason)))) {
      onProgress?.(`İstek sınırına ulaşıldı. Bir dakika sonra devam edilecek (${i}/${entries.length}).`);
      await new Promise((resolve) => setTimeout(resolve, 60_000));
      checkProfile();
      results = await Promise.allSettled(results.map((result, index) =>
        result.status === "fulfilled" ? result.value : resolveEntry(batch[index]),
      ));
    }
    results.forEach((result, index) => {
      if (result.status === "rejected") failed++;
      else if (result.value) resolved.push(result.value);
      else unmatched.push(batch[index].title);
    });
    onProgress?.(`İçerikler eşleştiriliyor… ${i + batch.length}/${entries.length}`);
  }

  checkProfile();
  const { added, updated } = mergeImportedItems(resolved);
  return { imported: added, updated, skipped: resolved.length - added - updated, unmatched, failed };
}
