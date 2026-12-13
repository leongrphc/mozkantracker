"use client";

import { useEffect, useMemo, useState } from "react";
import { PosterCard, type PosterCardData } from "@/components/poster-card";
import { similarCards, toCard } from "@/lib/to-card";
import type { SearchItem } from "@/lib/tmdb";
import { FAVORITES, itemKey, useTracker } from "@/lib/tracker";
import { blendPicks, recommendationSeeds } from "../../../shared/recommendations";

async function request<T>(params: URLSearchParams, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/tmdb?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok) throw new Error("Öneriler alınamadı");
  return response.json();
}

interface Selection {
  picks: { item: PosterCardData; source: number }[];
  popular: boolean;
}

export function Recommendations() {
  const { list, customLists } = useTracker();
  const favorites = customLists?.find((group) => group.id === FAVORITES)?.items;
  const seeds = useMemo(() => recommendationSeeds(Object.values(list), favorites ?? []), [list, favorites]);
  const [result, setResult] = useState<{
    seeds: typeof seeds;
    selection?: Selection;
  } | null>(null);
  const loading = result?.seeds !== seeds;

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const { signal } = controller;
    const tracked = Object.values(list);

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
      if (picks.length) return { picks, popular: false };
      const params = new URLSearchParams({ path: "/trending/all/week" });
      const { results } = await request<{ results: SearchItem[] }>(params, signal);
      const popular = results.filter((r) => r.media_type === "movie" || r.media_type === "tv").map(toCard);
      return { picks: blendPicks([popular], tracked), popular: true };
    }

    select().then(
      (selection) => { if (!signal.aborted) setResult({ seeds, selection }); },
      () => { if (!signal.aborted) setResult({ seeds }); },
    );
    return () => controller.abort();
  }, [seeds, list, loading]);

  if (loading) return <p role="status" className="mt-6">Öneriler hazırlanıyor…</p>;
  if (!result.selection) return (
    <div role="status" className="mt-6">
      Öneriler şu anda alınamıyor.{" "}
      <button type="button" className="underline" onClick={() => setResult(null)}>Tekrar dene</button>
    </div>
  );
  const { picks, popular } = result.selection;
  if (!picks.length) return <p className="mt-6">Bu hafta listende olmayan yeni bir öneri bulamadık.</p>;

  return (
    <section className="mt-6" aria-label="Öneriler">
      <h2 className="font-display text-2xl">{popular ? "Haftanın popülerleri" : "Beğenilerine göre"}</h2>
      <p className="mt-1 text-sm text-muted">
        {popular
          ? seeds.length ? "Benzer yeni yapım bulamadık. Bu hafta öne çıkanları keşfet."
            : "Kişisel öneriler için bir yapımı favorilerine ekle veya en az 8 puan ver."
          : "Favorilerin ve en az 8 puan verdiğin yapımlarla benzer film ve diziler."}
      </p>
      <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
        {picks.map(({ item, source }) => (
          <li key={itemKey(item.type, item.id)} className="min-w-0">
            <PosterCard item={item} />
            {!popular && <p className="mt-2 text-xs text-muted wrap-anywhere">
              <span className="font-medium text-fg">{seeds[source].title}</span> ile benzer
            </p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
