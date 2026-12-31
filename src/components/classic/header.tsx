import Link from "next/link";
import { SearchBox } from "@/components/classic/search-box";
import { AccountButton } from "@/components/account";
import { DesignToggleButton } from "@/components/design-switch";

/* Klasik tasarım: orijinal yapışkan üst menü */
export function ClassicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link
          href="/"
          prefetch={false}
          className="font-display text-2xl leading-none tracking-tight"
        >
          mozkan<span className="text-accent">tracker</span>
        </Link>
        <div className="hidden flex-1 sm:block">
          <SearchBox compact />
        </div>
        <nav aria-label="Ana menü" className="ml-auto hidden items-center text-sm md:flex">
          {[
            ["/kesfet", "Keşfet"],
            ["/takvim", "Takvim"],
            ["/listem", "Listem"],
            ["/indir", "İndir"],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              className="rounded-md px-2 py-2 text-muted hover:bg-surface hover:text-fg sm:px-3"
            >
              {label}
            </Link>
          ))}
        </nav>
        <DesignToggleButton className="ml-auto text-muted hover:bg-surface hover:text-fg sm:ml-0" />
        <AccountButton className="text-muted hover:bg-surface hover:text-fg" />
      </div>
      <div className="px-4 pb-3 sm:hidden">
        <SearchBox compact />
      </div>
    </header>
  );
}
