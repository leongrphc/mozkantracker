"use client";

import { PosterCard } from "@/components/poster-card";
import { itemKey } from "@/lib/tracker";
import { useRecommendations } from "@/lib/use-recommendations";

export function Recommendations() {
  const { seeds, loading, selection, retry } = useRecommendations();

  if (loading) return <p role="status" className="mt-6">Öneriler hazırlanıyor…</p>;
  if (!selection) return (
    <div role="status" className="mt-6">
      Öneriler şu anda alınamıyor.{" "}
      <button type="button" className="underline" onClick={retry}>Tekrar dene</button>
    </div>
  );
  const { picks, popular } = selection;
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
