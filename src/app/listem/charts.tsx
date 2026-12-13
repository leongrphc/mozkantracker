import { watchCharts } from "../../../shared/activity";
import type { TrackerState } from "@/lib/tracker";

function Columns({ values }: { values: { label: string; count: number; month?: string }[] }) {
  const max = Math.max(1, ...values.map((item) => item.count));
  return (
    <ol className="mt-5 flex gap-1 tabular-nums sm:gap-2">
      {values.map(({ label, count, month }) => (
        <li key={label} className="min-w-0 flex-1 text-center text-[10px] sm:text-xs" title={month}>
          <div className="flex h-28 flex-col justify-end border-b border-line">
            <span className="mb-1">{count}</span>
            <div aria-hidden className="mx-auto w-4/5 rounded-t-sm bg-accent"
              style={{ height: `${count / max * 80}%` }} />
          </div>
          <span className="mt-2 block text-muted">{label}</span>
        </li>
      ))}
    </ol>
  );
}

export function Charts({ list, watchEvents }: TrackerState) {
  const { monthlyActivity, ratingBuckets, topGenres, avgUserRating } = watchCharts(Object.values(list), new Date(), watchEvents?.filter((e) => list[e.itemKey]));
  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-3">
      <section>
        <h2 className="font-display text-2xl">Son 12 ayda izlediklerim</h2>
        <p className="mt-1 text-sm text-muted">Tarihli yapımlar, bölümler ve tekrarlar ayrı sayılır.</p>
        <Columns values={monthlyActivity} />
      </section>
      <section>
        <h2 className="font-display text-2xl">Puan dağılımım</h2>
        <p className="mt-1 text-sm text-muted">{avgUserRating
          ? `Ortalama puanın ${avgUserRating.toLocaleString("tr-TR")}/10` : "Puan verdiğinde dağılımı burada göreceksin."}</p>
        <Columns values={ratingBuckets.map(({ rating, count }) => ({ label: String(rating), count }))} />
      </section>
      <section>
        <h2 className="font-display text-2xl">Listemdeki türler</h2>
        <p className="mt-1 text-sm text-muted">{topGenres.length
          ? "Bir yapım birden fazla türde yer alabilir." : "Listende henüz tür bilgisi olan bir yapım yok."}</p>
        <ol className="mt-5 space-y-2 text-sm">
          {topGenres.map(({ name, count }) => (
            <li key={name} className="grid grid-cols-[minmax(0,2fr)_3fr_auto] items-center gap-3">
              <span className="truncate" title={name}>{name}</span>
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full bg-accent" style={{ width: `${count / topGenres[0].count * 100}%` }} />
              </div>
              <span className="tabular-nums">{count}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
