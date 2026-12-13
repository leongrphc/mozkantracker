"use client";

import Form from "next/form";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { PosterCardData } from "@/components/poster-card";

function SearchIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </svg>
  );
}

/**
 * nav: gezinme çubuğunda ikona dönüşen, odaklanınca açılan kutu.
 * page: sayfa içinde tam genişlikte büyük kutu.
 */
export function SearchBox({
  defaultValue,
  variant = "page",
  autoFocus = false,
}: {
  defaultValue?: string;
  variant?: "nav" | "page";
  autoFocus?: boolean;
}) {
  const nav = variant === "nav";
  const router = useRouter();
  const id = useId();
  const listId = `${id}-list`;
  const [q, setQ] = useState(defaultValue ?? "");
  const [items, setItems] = useState<PosterCardData[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((data: PosterCardData[]) => {
          setItems(data);
          setActive(-1);
        })
        .catch(() => {});
    }, 220);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const shown = open && q.trim().length >= 2 ? items : [];

  function go(item: PosterCardData) {
    setOpen(false);
    router.push(`/${item.type}/${item.id}`);
  }

  return (
    <div ref={boxRef} className={nav ? "relative" : "relative w-full"}>
      <Form
        action="/search"
        className={
          nav
            ? "group relative flex h-9 items-center border border-transparent transition-colors focus-within:border-fg/80 focus-within:bg-black/80 has-[input:not(:placeholder-shown)]:border-fg/80 has-[input:not(:placeholder-shown)]:bg-black/80"
            : "relative flex w-full items-center"
        }
        role="search"
        onSubmit={(e) => {
          if (active >= 0 && shown[active]) {
            e.preventDefault();
            go(shown[active]);
          } else {
            setOpen(false);
          }
        }}
      >
        <label
          htmlFor={`${id}-q`}
          className={nav ? "flex h-full cursor-pointer items-center px-2" : "pointer-events-none absolute left-4 flex items-center text-muted"}
        >
          <SearchIcon className={nav ? "h-5 w-5" : "h-5 w-5"} />
          <span className="sr-only">Dizi veya film ara</span>
        </label>
        <input
          id={`${id}-q`}
          name="q"
          type="search"
          required
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, shown.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
          placeholder={nav ? "Dizi veya film ara" : "Dizi veya film adı yaz…"}
          className={
            nav
              ? "w-0 min-w-0 bg-transparent text-base outline-none transition-[width] duration-300 placeholder:text-fg/60 focus:w-[calc(100vw-7rem)] focus:pr-2 sm:text-sm sm:focus:w-60 md:focus:w-28 lg:focus:w-60 [&:not(:placeholder-shown)]:w-[calc(100vw-7rem)] [&:not(:placeholder-shown)]:pr-2 sm:[&:not(:placeholder-shown)]:w-60 md:[&:not(:placeholder-shown)]:w-28 lg:[&:not(:placeholder-shown)]:w-60"
              : "w-full rounded-md border border-fg/30 bg-black/70 py-4 pl-12 pr-28 text-lg placeholder:text-muted focus:border-fg focus:outline-none"
          }
        />
        <button
          type="submit"
          className={
            nav
              ? "sr-only"
              : "absolute right-2 top-2 bottom-2 rounded bg-accent px-6 font-semibold text-accent-ink transition hover:bg-[#f6121d]"
          }
        >
          Ara
        </button>
      </Form>

      {shown.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className={`absolute top-full z-40 mt-2 overflow-hidden rounded border border-line bg-black/95 text-left shadow-2xl ${
            nav ? "right-0 w-[min(22rem,calc(100vw-4.5rem))]" : "inset-x-0"
          }`}
        >
          {shown.map((item, i) => (
            <li
              key={`${item.type}-${item.id}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                go(item);
              }}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${
                i === active ? "bg-white/10" : ""
              }`}
            >
              <div className="relative aspect-[2/3] w-8 shrink-0 overflow-hidden rounded bg-surface-2">
                {item.poster ? (
                  <Image src={item.poster} alt="" fill sizes="32px" className="object-cover" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted">
                  {item.type === "movie" ? "Film" : "Dizi"}
                  {item.year ? ` · ${item.year}` : ""}
                </p>
              </div>
              {item.rating ? (
                <span className="text-xs font-semibold tabular-nums text-good">
                  ★ {item.rating.toFixed(1)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
