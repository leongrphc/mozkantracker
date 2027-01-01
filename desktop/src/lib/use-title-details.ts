import { useEffect, useMemo, useState } from "react";
import { hasTmdbKey, tmdbDetail } from "./tmdb";
import type { TrackedItem, WebShow } from "./tracker";

export type ProfileItem = TrackedItem | WebShow;

const KEY = "mozkantracker.desktop.title_details";
/** Bir açılışta en çok bu kadar yapım sorulur; kalanı sonraki açılışta. */
const PER_VISIT = 20;

type Details = Record<string, { genres: string[]; backdrop: string | null }>;

function read(): Details {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}) as Details;
  } catch {
    return {};
  }
}

/**
 * Karttan eklenen yapımlarda tür ya da geniş görsel olmayabilir; izlenenlerinki
 * TMDB'den tamamlanır. Listeye yazılmaz: yazılsaydı eşitleme bunu kullanıcı
 * değişikliği sanır, başka cihazda silinen yapımı geri getirebilirdi.
 */
export function useTitleDetails(list: Record<string, ProfileItem>) {
  const [known, setKnown] = useState<Details>(read);

  useEffect(() => {
    if (!hasTmdbKey()) return;
    let alive = true;
    const cached = read();
    const queue = Object.entries(list)
      .filter(([key, item]) => item.status !== "plan" && item.type !== "tvm" && !cached[key] && (!item.genres?.length || !item.backdrop))
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .slice(0, PER_VISIT);
    if (!queue.length) return;
    const found: Details = {};
    void Promise.all(Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next && alive; next = queue.shift()) {
        const [key, item] = next;
        if (item.type === "tvm") continue;
        try {
          const { genres, backdrop } = await tmdbDetail(item.type, item.id);
          found[key] = { genres: genres.map((genre) => genre.name), backdrop };
        } catch {
          // Alınamazsa sonraki açılışta yeniden denenir.
        }
      }
    })).then(() => {
      if (!alive) return;
      const merged = { ...read(), ...found };
      try {
        localStorage.setItem(KEY, JSON.stringify(merged));
      } catch {
        // Depo doluysa yalnızca bu açılışta kullanılır.
      }
      setKnown(merged);
    });
    return () => {
      alive = false;
    };
    // Yalnızca açılışta: listedeki her değişiklikte yeniden sormaya gerek yok.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return useMemo(() => Object.fromEntries(Object.entries(list).map(([key, item]) => {
    const extra = known[key];
    return [key, extra
      ? { ...item, genres: item.genres?.length ? item.genres : extra.genres, backdrop: item.backdrop ?? extra.backdrop }
      : item];
  })) as Record<string, ProfileItem>, [list, known]);
}
