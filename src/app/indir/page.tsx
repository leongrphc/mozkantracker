import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { fetchLatestRelease } from "@/lib/releases";
import { DownloadCards } from "./download-cards";

export const metadata: Metadata = {
  title: "Masaüstü İndir",
  description:
    "mozkantracker Desktop'ı Windows, macOS ve Linux için ücretsiz indirin: reklamsız HLS oynatıcı, çift altyazı, Letterboxd/Trakt içe aktarım ve TV yayını.",
};

const HIGHLIGHTS = [
  {
    title: "Anahtarsız Hazır Kurulum",
    desc: "TMDB API anahtarı oluşturmana gerek kalmadan kurduğun anda aramaya ve izlemeye başla.",
  },
  {
    title: "Akıllı Dil Profilleri & Çift Altyazı",
    desc: "Varsayılan Orijinal Ses + TR Altyazı, eşzamanlı TR+EN çift altyazı ve CP1254/UTF-8 desteği.",
  },
  {
    title: "Reklamsız HLS, Skip Intro & Chromecast",
    desc: "Dahili HLS oynatıcı, jenerik atlama, otomatik kaynak geçişi, VLC/MPV ve LAN üzerinden TV yayını.",
  },
  {
    title: "Letterboxd / Trakt & Bulut Yedekleme",
    desc: "CSV/JSON listelerini içeri aktar, izleme istatistiklerini ve günlüğünü takip et.",
  },
];

async function ReleaseLoader() {
  await connection();
  const release = await fetchLatestRelease();
  return (
    <div className="space-y-8">
      <DownloadCards release={release} />
      {release.notes && (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="font-display text-2xl text-fg">Sürüm Notları (v{release.version})</h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg/85">
            {release.notes}
          </p>
        </section>
      )}
    </div>
  );
}

export default function DownloadPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-12">
      <header className="text-center">
        <h1 className="font-display text-5xl tracking-tight sm:text-6xl">
          mozkantracker <span className="italic text-accent">Masaüstü</span>
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          Windows, macOS ve Linux için hızlı, reklamsız ve Türkçe odaklı dizi/film takip ve HLS
          oynatıcı uygulaması.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
        }
      >
        <ReleaseLoader />
      </Suspense>

      <section className="grid gap-4 sm:grid-cols-2">
        {HIGHLIGHTS.map((h) => (
          <div key={h.title} className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="font-display text-xl text-fg">{h.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">{h.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
