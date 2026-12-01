import {
  tmdbDetail,
  tmdbDiscover,
  tmdbSearch,
  tmdbTrending,
  type TmdbCard,
  type TmdbMediaType,
} from "./tmdb";
import { getTrackerSnapshot, type TrackedItem } from "./tracker";

export interface RobotReply {
  text: string;
  items: TmdbCard[];
}

export const ROBOT_SUGGESTIONS = [
  { label: "Bana özel öner", prompt: "Bana özel öner" },
  { label: "Şaşırt beni", prompt: "Şaşırt beni" },
  { label: "Güldürecek film", prompt: "Bu akşam güldürecek bir film" },
  { label: "Gerilim / Korku", prompt: "İyi bir korku filmi" },
  { label: "Yüksek puanlı diziler", prompt: "En yüksek puanlı diziler" },
  { label: "Bilim kurgu", prompt: "Bilim kurgu filmi" },
  { label: "Yeni filmler", prompt: `${new Date().getFullYear()} filmleri` },
];

const fold = (raw: string) =>
  raw
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");

const GENRE_MAP: [RegExp, number, string][] = [
  [/\b(gul|guldur|komik|komedi|eglen|kahkaha)\w*/, 35, "Komedi"],
  [/\b(kork|urk|dehset)\w*/, 27, "Korku"],
  [/\b(gerilim|gergin|thriller)\w*/, 53, "Gerilim"],
  [/\b(aksiyon|patlama|dovus)\w*/, 28, "Aksiyon"],
  [/\b(romant|ask|sevgili)\w*/, 10749, "Romantik"],
  [/\b(dram|duygusal|aglat|huzun)\w*/, 18, "Dram"],
  [/\b(bilim ?kurgu|uzay|gelecek)\w*/, 878, "Bilim Kurgu"],
  [/\b(fantastik|buyu|ejderha)\w*/, 14, "Fantastik"],
  [/\b(animasyon|cizgi|anime)\w*/, 16, "Animasyon"],
  [/\b(macera)\w*/, 12, "Macera"],
  [/\b(suc|polisiye|dedektif|mafya)\w*/, 80, "Suç"],
  [/\b(belgesel)\w*/, 99, "Belgesel"],
];

function excludeDone(items: TmdbCard[], tracked: TrackedItem[]): TmdbCard[] {
  const doneKeys = new Set(
    tracked.filter((t) => t.status === "done").map((t) => `${t.type}:${t.id}`),
  );
  const filtered = items.filter((i) => !doneKeys.has(`${i.type}:${i.id}`));
  return filtered.length > 0 ? filtered : items;
}

async function personalizedPick(tracked: TrackedItem[]): Promise<RobotReply> {
  if (tracked.length === 0) {
    const trending = await tmdbTrending("all");
    return {
      text: "Henüz listende yapım yok; haftanın popülerlerinden başladım:",
      items: trending.slice(0, 12),
    };
  }

  const ranked = [...tracked].sort((a, b) => {
    const scoreA = (a.userRating ?? 0) * 10 + (a.status === "watching" ? 5 : 0);
    const scoreB = (b.userRating ?? 0) * 10 + (b.status === "watching" ? 5 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.updatedAt - a.updatedAt;
  });

  const seed = ranked[0];
  try {
    const detail = await tmdbDetail(seed.type, seed.id);
    if (detail.similar.length > 0) {
      const picks = excludeDone(detail.similar, tracked).slice(0, 12);
      return {
        text: `Listendeki “${detail.title}” beğenine göre senin için seçtiklerim:`,
        items: picks,
      };
    }
    if (detail.genres.length > 0) {
      const disc = await tmdbDiscover({
        type: seed.type,
        genreId: detail.genres[0].id,
        sortBy: "vote_average.desc",
        minRating: 7,
      });
      return {
        text: `${detail.genres[0].name} türünde senin zevkine yakın yüksek puanlı öneriler:`,
        items: excludeDone(disc, tracked).slice(0, 12),
      };
    }
  } catch {
    // Seed detayı alınamazsa trendlere düş
  }

  const fallback = await tmdbTrending(seed.type);
  return {
    text: "Takip listene göre öne çıkan öneriler:",
    items: excludeDone(fallback, tracked).slice(0, 12),
  };
}

export async function askRobot(
  prompt: string,
  trackedItems?: TrackedItem[],
): Promise<RobotReply> {
  const q = fold(prompt.trim());
  if (!q) {
    return { text: "Ne izlemek istediğini yaz, sana hemen öneriler getireyim.", items: [] };
  }

  const tracked = trackedItems ?? Object.values(getTrackerSnapshot().list);

  if (/\b(bana ozel|zevkim|listeme gore|benim icin)\b/.test(q)) {
    return personalizedPick(tracked);
  }

  const wantsSeries = /\bdizi(ler|leri|si)?\b/.test(q);
  const wantsMovie = /\bfilm(ler|leri|i)?\b/.test(q);
  const wantsTop = /\b(puan|iyi|en iyi|imdb|kaliteli|efsane|klasik)\w*/.test(q);
  const wantsNew = /\b(yeni|son cikan|guncel|vizyon)\w*/.test(q);
  const wantsRandom = /\b(rastgele|sasirt|ne izlesem|oner|surpriz)\w*/.test(q);
  const yearMatch = q.match(/\b(19[6-9]\d|20[0-2]\d)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : undefined;
  const genreMatch = GENRE_MAP.find(([re]) => re.test(q));

  const type: TmdbMediaType = wantsSeries && !wantsMovie ? "tv" : "movie";

  if (genreMatch || wantsTop || wantsNew || year) {
    const items = await tmdbDiscover({
      type,
      genreId: genreMatch?.[1],
      year,
      sortBy: wantsTop
        ? "vote_average.desc"
        : wantsNew
          ? type === "movie"
            ? "primary_release_date.desc"
            : "first_air_date.desc"
          : "popularity.desc",
      minRating: wantsTop ? 7.5 : undefined,
    });

    const parts: string[] = [];
    if (year) parts.push(`${year}`);
    if (genreMatch) parts.push(genreMatch[2]);
    if (wantsTop) parts.push("yüksek puanlı");
    parts.push(type === "tv" ? "diziler" : "filmler");

    return {
      text: `İsteğine göre ${parts.join(" ")} seçtim:`,
      items: excludeDone(items, tracked).slice(0, 12),
    };
  }

  if (wantsRandom) {
    const trending = await tmdbTrending(wantsSeries ? "tv" : wantsMovie ? "movie" : "all");
    const pool = excludeDone(trending, tracked);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 12);
    return {
      text: "Senin için bu haftanın öne çıkanlarından karışık bir seçki hazırladım:",
      items: shuffled,
    };
  }

  const searchRes = await tmdbSearch(prompt);
  if (searchRes.length > 0) {
    return {
      text: `“${prompt}” için en yakın sonuçları buldum:`,
      items: excludeDone(searchRes, tracked).slice(0, 12),
    };
  }

  const fallback = await tmdbTrending("all");
  return {
    text: "Tam eşleşme bulamadım ama şu popüler yapımlar ilgini çekebilir:",
    items: excludeDone(fallback, tracked).slice(0, 12),
  };
}
