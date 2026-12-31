import Link from "next/link";
import type { Metadata, Viewport } from "next";
import { Geist, Instrument_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { AccountSync } from "@/components/account";
import { ClassicHeader } from "@/components/classic/header";
import { Design } from "@/components/design";
import { DesignSwitch } from "@/components/design-switch";
import { MobileNav, SiteHeader } from "@/components/site-header";
import { designBootScript } from "@/lib/design-script";
import { ServiceWorker } from "@/components/service-worker";
import { StorageNotice } from "@/components/storage-notice";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

/** Klasik tasarımın serif başlık yazısı */
const instrument = Instrument_Serif({
  variable: "--font-instrument",
  weight: "400",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: {
    default: "mozkantracker",
    template: "%s · mozkantracker",
  },
  description:
    "Dizi ve filmleri ara, Türkiye'de hangi platformda izleyebileceğini gör, izlediklerini takip et.",
  appleWebApp: { capable: true, title: "mozkantracker", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#141414",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="tr"
      data-design="cinema"
      suppressHydrationWarning
      className={`${geistSans.variable} ${instrument.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: designBootScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Design cinema={<SiteHeader />} classic={<ClassicHeader />} />
        <main className="flex-1">{children}</main>
        <MobileNav />
        <StorageNotice />
        <AccountSync />
        <ServiceWorker />
        <footer className="mt-16 classic:mt-0 classic:border-t classic:border-line">
          <div className="px-gutter mx-auto flex max-w-5xl flex-col gap-4 py-10 text-xs leading-relaxed text-[#808080] classic:py-6 classic:text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>
            Veriler{" "}
            <a
              href="https://www.themoviedb.org"
              className="underline hover:text-fg"
              target="_blank"
              rel="noreferrer"
            >
              TMDB
            </a>{" "}
            ve{" "}
            <a
              href="https://www.justwatch.com/tr"
              className="underline hover:text-fg"
              target="_blank"
              rel="noreferrer"
            >
              JustWatch
            </a>{" "}
            kaynaklıdır. Bu ürün TMDB API&apos;sini kullanır ancak TMDB
            tarafından onaylanmamıştır. Bu site hiçbir video içeriği
            barındırmaz; içerikler üçüncü taraf kaynaklardan gösterilir.{" "}
            <Link href="/yasal" className="underline hover:text-fg">
              Yasal uyarı ve telif hakkı bildirimi
            </Link>{" "}
            ·{" "}
            <Link href="/gizlilik" className="underline hover:text-fg">
              Gizlilik
            </Link>
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <span>Tasarım</span>
              <DesignSwitch />
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
