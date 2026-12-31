"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountButton } from "@/components/account";
import { DesignToggleButton } from "@/components/design-switch";
import { SearchBox } from "@/components/search-box";

const LINKS: [string, string][] = [
  ["/", "Ana Sayfa"],
  ["/kesfet", "Keşfet"],
  ["/takvim", "Takvim"],
  ["/listem", "Listem"],
  ["/indir", "İndir"],
];

const ICONS: Record<string, string> = {
  "/": "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  "/kesfet": "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z",
  "/takvim": "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 10h18M8 15h2m4 0h2",
  "/listem": "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5ZM9 9h6m-3-3v6",
  "/indir": "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
};

export function MobileNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/izle/")) return null;
  return (
    <nav aria-label="Mobil menü" className="mobile-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
      {LINKS.map(([href, label]) => {
        const active = isActive(pathname, href);
        return (
          <Link key={href} href={href} prefetch={false} aria-current={active ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] focus-visible:outline-offset-[-3px] ${active ? "font-bold text-fg" : "font-medium text-muted"}`}>
            {active && <span aria-hidden="true" className="absolute -top-px h-[3px] w-9 rounded-b bg-accent" />}
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[22px]" fill="none" stroke="currentColor"
              strokeWidth={active ? 2.2 : 1.7} strokeLinecap="round" strokeLinejoin="round">
              <path d={ICONS[href]} />
            </svg>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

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
      <div className="px-gutter flex h-full items-center gap-4 sm:gap-6 lg:gap-10 max-sm:[&:has(input:focus)>a]:hidden max-sm:[&:has(input:not(:placeholder-shown))>a]:hidden md:max-lg:[&:has(input:focus)>a]:hidden md:max-lg:[&:has(input:not(:placeholder-shown))>a]:hidden">
        <Link
          href="/"
          prefetch={false}
          className="shrink-0 text-xl font-black uppercase leading-none tracking-tight text-accent sm:text-2xl"
        >
          mozkan<span className="font-semibold text-fg/90">tracker</span>
        </Link>

        <nav aria-label="Ana menü" className="hidden items-center text-sm md:flex">
          <ul className="flex items-center gap-5">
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
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <SearchBox variant="nav" />
          {/* Telefonda yer dar; tasarım seçimi altbilgide de var. */}
          <DesignToggleButton className="text-fg/80 hover:text-fg max-sm:hidden" />
          <AccountButton className="text-fg/80 hover:text-fg" />
        </div>
      </div>
    </header>
  );
}
