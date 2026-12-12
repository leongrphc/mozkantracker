"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { DesignToggleButton } from "@/components/design-switch";
import { SearchBox } from "@/components/search-box";

const LINKS: [string, string][] = [
  ["/", "Ana Sayfa"],
  ["/kesfet", "Keşfet"],
  ["/takvim", "Takvim"],
  ["/listem", "Listem"],
  ["/indir", "İndir"],
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/**
 * Üstte saydam başlayan, kaydırınca koyulaşan gezinme çubuğu.
 * Ana sayfadaki büyük afiş bu çubuğun altına uzanır.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-30 h-16 transition-colors duration-500 ${
        solid
          ? "bg-bg"
          : "bg-gradient-to-b from-black/80 via-black/40 to-transparent"
      }`}
    >
      <div className="px-gutter flex h-full items-center gap-4 sm:gap-6 lg:gap-10 max-sm:[&:has(input:focus)_nav]:hidden max-sm:[&:has(input:not(:placeholder-shown))_nav]:hidden">
        <Link
          href="/"
          prefetch={false}
          className="shrink-0 text-xl font-black uppercase leading-none tracking-tight text-accent sm:text-2xl"
        >
          mozkan<span className="font-semibold text-fg/90">tracker</span>
        </Link>

        <nav aria-label="Ana menü" className="flex items-center text-sm">
          <ul className="hidden items-center gap-5 md:flex">
            {LINKS.map(([href, label]) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={
                      active
                        ? "font-semibold text-fg"
                        : "text-fg/75 transition-colors hover:text-fg/50"
                    }
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <details key={pathname} className="group relative md:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-1 whitespace-nowrap font-semibold [&::-webkit-details-marker]:hidden">
              Göz at
              <span aria-hidden="true" className="text-[10px] transition-transform group-open:rotate-180">
                ▼
              </span>
            </summary>
            <ul className="absolute left-1/2 top-full mt-4 w-56 -translate-x-1/2 border-t-2 border-fg bg-black/95 py-2 text-center shadow-2xl">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch={false}
                    className={`block px-4 py-3 hover:bg-white/5 ${
                      isActive(pathname, href) ? "font-semibold text-fg" : "text-fg/70"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <SearchBox variant="nav" />
          <DesignToggleButton className="text-fg/80 hover:text-fg" />
        </div>
      </div>
    </header>
  );
}
