"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PosterCardData } from "@/components/poster-card";
import { similarCards, toCard } from "@/lib/to-card";
import type { SearchItem } from "@/lib/tmdb";
import { FAVORITES, useTracker } from "@/lib/tracker";
import { blendPicks, recommendationSeeds } from "../../shared/recommendations";

async function request<T>(params: URLSearchParams, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/tmdb?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok) throw new Error("Öneriler alınamadı");
  return response.json();
}

export interface Selection {
  picks: { item: PosterCardData; source: number }[];
  popular: boolean;
}

/**
 * Favoriler ve 8+ puan verilen yapımlara benzeyenler ("Listem" sayfası ve ana
 * sayfadaki "… izlediğin için" rafı). Benzer bulunamazsa `fallback` açıkken
 * haftanın popülerleri döner; ana sayfa bunu istemez (zaten popüler rafları var).
 */
export function useRecommendations({ fallback = true }: { fallback?: boolean } = {}) {
  const { list, customLists } = useTracker();
  const favorites = customLists?.find((group) => group.id === FAVORITES)?.items;
  const candidates = recommendationSeeds(Object.values(list), favorites ?? []);
  // Yalnızca tohum yapımlar değişince yeniden istenir: listeye bir şey eklemek
  // (ör. önizlemedeki "Listeme ekle") rafı baştan yükletmesin, kota yemesin.
  const seedKey = candidates.map((seed) => `${seed.type}:${seed.id}`).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- seedKey değişince yenilenir
  const seeds = useMemo(() => candidates, [seedKey]);
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  }, [list]);
  const [result, setResult] = useState<{
    seedKey: string;
    selection?: Selection;
  } | null>(null);
  const loading = result?.seedKey !== seedKey;

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const { signal } = controller;
    const tracked = Object.values(listRef.current);

    async function select(): Promise<Selection> {
      const groups = await Promise.all(seeds.map(async ({ type, id }) => {
        const params = new URLSearchParams({ path: `/${type}/${id}`, append_to_response: "recommendations" });
        try {
          const detail = await request<Parameters<typeof similarCards>[1]>(params, signal);
          return similarCards(type, detail);
        } catch {
          return [];
        }
      }));
      const picks = blendPicks(groups, tracked);
      if (picks.length || !fallback) return { picks, popular: false };
      const params = new URLSearchParams({ path: "/trending/all/week" });
      const { results } = await request<{ results: SearchItem[] }>(params, signal);
      const popular = results.filter((r) => r.media_type === "movie" || r.media_type === "tv").map(toCard);
      return { picks: blendPicks([popular], tracked), popular: true };
    }

    select().then(
      (selection) => { if (!signal.aborted) setResult({ seedKey, selection }); },
      () => { if (!signal.aborted) setResult({ seedKey }); },
    );
    return () => controller.abort();
  }, [seeds, seedKey, loading, fallback]);

  return { seeds, loading, selection: loading ? undefined : result?.selection, retry: () => setResult(null) };
}
