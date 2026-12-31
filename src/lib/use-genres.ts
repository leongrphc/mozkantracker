"use client";

import { useEffect, useMemo, useState } from "react";
import type { ListItem } from "./tracker";

const KEY = "mozkantracker:genres";
/** Bir açılışta en çok bu kadar yapım sorulur; kalanı sonraki açılışta. */
const PER_VISIT = 20;

type Genres = Record<string, string[]>;

function read(): Genres {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}) as Genres;
  } catch {
    return {};
  }
}

/**
 * Karttan eklenen yapımlarda tür bilgisi olmaz; izlenenlerinki TMDB'den
 * tamamlanır. Listeye yazılmaz: yazılsaydı eşitleme bunu kullanıcı değişikliği
 * sanır, başka cihazda silinen yapımı geri getirebilirdi.
 */
export function useGenres(list: Record<string, ListItem>) {
  const [known, setKnown] = useState<Genres>({});

  useEffect(() => {
    const abort = new AbortController();
    const cached = read();
    const missing = Object.values(list)
      .filter((item) => item.status !== "plan" && item.type !== "tvm" && !item.genres?.length)
      .filter((item) => !cached[`${item.type}:${item.id}`])
      .slice(0, PER_VISIT);
    void (async () => {
      const found: Genres = {};
      const queue = [...missing];
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let item = queue.shift(); item && !abort.signal.aborted; item = queue.shift()) {
          try {
            const params = new URLSearchParams({ path: `/${item.type}/${item.id}`, language: "tr-TR" });
            const res = await fetch(`/api/tmdb?${params}`, { signal: abort.signal });
            if (!res.ok) continue;
            const { genres } = (await res.json()) as { genres?: { name: string }[] };
            if (genres) found[`${item.type}:${item.id}`] = genres.map((genre) => genre.name);
          } catch {
            // Tür bilgisi süs; alınamazsa sonraki açılışta yeniden denenir.
          }
        }
      }));
      if (abort.signal.aborted) return;
      const next = { ...read(), ...found };
      if (missing.length) {
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Depo doluysa yalnızca bu açılışta kullanılır.
        }
      }
      setKnown(next);
    })();
    return () => abort.abort();
    // Yalnızca açılışta: listedeki her değişiklikte yeniden sormaya gerek yok.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return useMemo(() => Object.fromEntries(Object.entries(list).map(([key, item]) =>
    [key, item.genres?.length || !known[key] ? item : { ...item, genres: known[key] }],
  )) as Record<string, ListItem>, [list, known]);
}
