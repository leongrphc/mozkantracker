"use client";

import Link from "next/link";

export default function WatchError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="font-display text-3xl">Oynatıcı yüklenemedi</h1>
      <p className="mt-2 text-sm text-muted">
        Kaynağa ulaşılamadı. Tekrar deneyebilir veya ana sayfaya dönebilirsin.
      </p>
      {error.digest ? (
        <p className="mt-1 text-xs text-muted">Kod: {error.digest}</p>
      ) : null}
      <div className="mt-6 flex justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:brightness-110"
        >
          Tekrar dene
        </button>
        <Link
          href="/"
          className="rounded-full border border-line px-5 py-2 text-sm hover:border-accent"
        >
          Ana sayfa
        </Link>
      </div>
    </div>
  );
}
