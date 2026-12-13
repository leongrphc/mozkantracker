import { tmdbSearch, type TmdbMediaType } from "./tmdb";
import { activeProfileId } from "./profiles";
import { addMissingItems, type TrackedItem, type TrackerState, type WatchStatus } from "./tracker";

export interface ExternalEntry {
  tmdbId?: number;
  type: TmdbMediaType;
  title: string;
  year?: string;
  status: WatchStatus;
  userRating?: number;
  note?: string;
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
        status: "done",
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

async function resolveEntry(entry: ExternalEntry): Promise<TrackedItem | null> {
  let id = entry.tmdbId;
  let title = entry.title;
  let poster: string | null = null;
  let rating: number | undefined;
  if (!id) {
    const hits = await tmdbSearch(entry.title);
    const match = hits.find((hit) =>
      hit.type === entry.type && (!entry.year || hit.year === entry.year),
    );
    if (!match) return null;
    ({ id, title, poster, rating } = match);
  }
  const now = Date.now();
  return {
    id, type: entry.type, title, year: entry.year, poster, rating,
    status: entry.status, userRating: entry.userRating, note: entry.note?.trim() || undefined,
    addedAt: now, updatedAt: now,
  };
}

export async function importExternalEntries(
  entries: ExternalEntry[],
  onProgress?: (message: string) => void,
): Promise<{ imported: number; skipped: number; failed: number }> {
  const profile = activeProfileId();
  const checkProfile = () => {
    if (profile !== activeProfileId()) {
      throw new Error("Profil değiştiği için aktarım iptal edildi.");
    }
  };
  const resolved: TrackedItem[] = [];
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
    for (const result of results) {
      if (result.status === "rejected") failed++;
      else if (result.value) resolved.push(result.value);
    }
    onProgress?.(`İçerikler eşleştiriliyor… ${i + batch.length}/${entries.length}`);
  }

  checkProfile();
  const imported = addMissingItems(resolved);
  return { imported, skipped: entries.length - imported - failed, failed };
}
