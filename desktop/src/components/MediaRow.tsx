import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface MediaRowProps {
  title: string;
  /** "Tümünü gör" bağlantısı için tıklama */
  onSeeAll?: () => void;
  seeAllLabel?: string;
  /** her öğenin genişliği */
  itemClassName?: string;
  children: ReactNode[];
}

/**
 * Tam genişlikte yatay raf: kenarlarda sayfa sayfa kaydıran oklar,
 * kartların üzerine gelince büyümesi için dikey taşma payı.
 */
export function MediaRow({
  title,
  onSeeAll,
  seeAllLabel = "Tümünü gör",
  itemClassName = "w-[44vw] sm:w-[30vw] md:w-[23vw] xl:w-[18.5vw]",
  children,
}: MediaRowProps) {
  const scroller = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () =>
      setEdge({
        start: el.scrollLeft < 8,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
      });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [children.length]);

  if (!children.length) return null;

  const page = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  const arrow =
    "absolute inset-y-0 z-20 flex w-[var(--gutter)] items-center justify-center bg-black/50 text-fg opacity-0 transition hover:bg-black/70 group-hover/row:opacity-100 focus-visible:opacity-100";

  return (
    <section className="group/row relative py-3">
      <div className="px-gutter mb-2 flex items-baseline gap-3">
        <h2 className="text-lg font-bold text-fg sm:text-xl lg:text-2xl">{title}</h2>
        {onSeeAll && (
          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex items-center text-xs font-semibold text-[#54b9c5] opacity-0 transition group-hover/row:opacity-100 focus-visible:opacity-100"
          >
            {seeAllLabel} <ChevronRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="relative">
        {!edge.start && (
          <button type="button" onClick={() => page(-1)} aria-label="Önceki" className={`${arrow} left-0 rounded-r`}>
            <ChevronLeft className="h-9 w-9" />
          </button>
        )}
        <ul
          ref={scroller}
          className="scroll-row px-gutter -my-6 flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-2 overflow-x-auto py-6 sm:gap-2.5"
        >
          {children.map((child, i) => (
            <li key={i} className={`shrink-0 snap-start ${itemClassName}`}>
              {child}
            </li>
          ))}
        </ul>
        {!edge.end && (
          <button type="button" onClick={() => page(1)} aria-label="Sonraki" className={`${arrow} right-0 rounded-l`}>
            <ChevronRight className="h-9 w-9" />
          </button>
        )}
      </div>
    </section>
  );
}
