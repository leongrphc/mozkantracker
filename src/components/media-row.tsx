"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-8 w-8" aria-hidden="true">
      <path d={dir === "left" ? "m15 5-7 7 7 7" : "m9 5 7 7-7 7"} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Tam genişlikte yatay raf. Masaüstünde kenarlarda sayfa sayfa kaydıran
 * oklar çıkar; dokunmatikte doğal kaydırma kullanılır.
 */
export function MediaRow({
  title,
  href,
  hrefLabel = "Tümünü gör",
  itemClassName = "w-[42vw] sm:w-[30vw] md:w-[23vw] xl:w-[18.5vw]",
  children,
}: {
  title: string;
  href?: string;
  hrefLabel?: string;
  /** her öğenin genişliği */
  itemClassName?: string;
  children: ReactNode[];
}) {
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
  }, []);

  if (!children.length) return null;

  const page = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  const arrow =
    "absolute inset-y-0 z-20 hidden w-[var(--gutter)] items-center justify-center bg-black/50 text-fg opacity-0 transition hover:bg-black/70 group-hover/row:opacity-100 focus-visible:opacity-100 md:flex";

  return (
    <section className="group/row relative py-3 sm:py-4">
      <div className="px-gutter mb-2 flex items-baseline gap-3">
        <h2 className="text-lg font-bold sm:text-xl lg:text-2xl">{title}</h2>
        {href ? (
          <Link
            href={href}
            prefetch={false}
            className="text-xs font-semibold text-[#54b9c5] opacity-0 transition group-hover/row:opacity-100 focus-visible:opacity-100"
          >
            {hrefLabel} ›
          </Link>
        ) : null}
      </div>
      <div className="relative">
        {!edge.start ? (
          <button type="button" onClick={() => page(-1)} aria-label="Önceki" className={`${arrow} left-0 rounded-r`}>
            <Chevron dir="left" />
          </button>
        ) : null}
        <ul
          ref={scroller}
          className="scroll-row px-gutter flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-2 overflow-x-auto overflow-y-visible py-6 -my-6 sm:gap-2.5"
        >
          {children.map((child, i) => (
            <li key={i} className={`shrink-0 snap-start ${itemClassName}`}>
              {child}
            </li>
          ))}
        </ul>
        {!edge.end ? (
          <button type="button" onClick={() => page(1)} aria-label="Sonraki" className={`${arrow} right-0 rounded-l`}>
            <Chevron dir="right" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
