import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { primary, secondary } from "./ui";

function PosterWall({ posters }: { posters: string[] }) {
  if (!posters.length) return null;
  const columns = [0, 1, 2].map((c) => posters.filter((_, i) => i % 3 === c));
  return (
    <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[50svh] overflow-hidden lg:bottom-0 lg:left-[44%] lg:h-auto">
      <div className="grid grid-cols-3 gap-2 px-2 sm:gap-3 lg:gap-4 lg:px-0 lg:pr-4">
        {columns.map((column, c) => (
          <div
            key={c}
            style={{ "--from": c === 1 ? "-14%" : "10%" } as React.CSSProperties}
            className={`space-y-2 motion-safe:animate-[poster-settle_9s_cubic-bezier(0.16,1,0.3,1)] sm:space-y-3 lg:space-y-4 ${c === 1 ? "-mt-24" : "-mt-6"}`}
          >
            {column.map((src) => (
              <div key={src} className="relative aspect-[2/3] overflow-hidden rounded-md bg-surface-2">
                <Image src={src} alt="" fill sizes="(min-width: 1024px) 18vw, 33vw" className="object-cover" />
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* Telefonda yazı afişlerin üstüne biner: alttan koyulaş. Masaüstünde soldan. */}
      <div className="absolute inset-0 bg-gradient-to-t from-bg from-8% via-bg/75 via-45% to-transparent lg:hidden" />
      <div className="absolute inset-0 hidden bg-gradient-to-r from-bg via-bg/30 to-transparent lg:block" />
      <div className="absolute inset-x-0 bottom-0 hidden h-40 bg-gradient-to-t from-bg to-transparent lg:block" />
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 to-transparent" />
    </div>
  );
}

/** Giriş ve hesap seçimi ekranlarının ortak zemini. */
export function AccountStage({ posters, children }: { posters: string[]; children: ReactNode }) {
  return (
    <section className="relative isolate -mt-16 flex min-h-svh items-end overflow-hidden classic:mt-0 lg:items-center">
      <PosterWall posters={posters} />
      <div className="px-gutter w-full pb-14 pt-[38svh] lg:py-28">
        <div className="max-w-md">{children}</div>
      </div>
    </section>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.35.6 4.6 1.8l3.44-3.45A11.98 11.98 0 0 0 1.27 6.61l4.01 3.1C6.22 6.88 8.87 4.77 12 4.77Z" />
    </svg>
  );
}

export function LoginView({
  posters, loading, google, devLogin, notice, status, working, localCount, onGoogle, onTestLogin,
}: {
  posters: string[];
  loading: boolean;
  google: boolean;
  devLogin: boolean;
  /** Hesaplar kapalı ya da sunucuya ulaşılamıyor. */
  notice: string | null;
  status: string | null;
  working: boolean;
  localCount: number;
  onGoogle: () => void;
  onTestLogin: (who: "a" | "b") => void;
}) {
  return (
    <AccountStage posters={posters}>
      <h1 className="font-display text-[2.6rem] leading-[1.02] tracking-tight text-balance sm:text-6xl">
        Kaldığın yer, her ekranında.
      </h1>
      <p className="mt-5 text-base leading-relaxed text-fg/80 sm:text-lg">
        Telefonda başla, bilgisayarda aynı saniyeden sürdür. Listen ve izlediğin bölümler hesabında durur.
      </p>

      {status && (
        <p role="status" className="mt-6 border-l-4 border-amber-400 bg-surface px-4 py-3 text-sm leading-relaxed">{status}</p>
      )}

      <div className="mt-8">
        {notice ? (
          <p className="rounded-md bg-surface px-4 py-3 text-sm leading-relaxed text-fg/80">{notice}</p>
        ) : (
          <>
            <button type="button" disabled={loading || working || !google} onClick={onGoogle} className={`${primary} min-h-14 w-full text-base`}>
              <GoogleMark />
              {working ? "Google açılıyor…" : "Google ile giriş yap"}
            </button>
            <p className="mt-4 text-sm leading-relaxed text-fg/70">
              Hesabın yoksa aynı düğme senin için açar. Yeni şifre gerekmez.
            </p>
            {localCount > 0 && (
              <p className="mt-2 text-sm leading-relaxed text-fg/70">
                Bu cihazdaki <strong className="text-fg">{localCount} yapım</strong> hesabındaki listeyle birleşir.
              </p>
            )}
          </>
        )}
      </div>

      {devLogin && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-4 text-xs text-muted">
          Yalnızca yerelde:
          {(["a", "b"] as const).map((who) => (
            <button key={who} type="button" disabled={working} onClick={() => onTestLogin(who)}
              className={`${secondary} min-h-9 px-3 text-xs`}>
              Test {who.toUpperCase()} ile gir
            </button>
          ))}
        </div>
      )}

      <p className="mt-10 text-xs leading-relaxed text-muted">
        Girişsiz de kullanabilirsin; o zaman her şey bu tarayıcıda kalır.{" "}
        <Link href="/gizlilik" className="underline underline-offset-2 hover:text-fg">Neyi saklıyoruz?</Link>
      </p>
    </AccountStage>
  );
}

export function ConflictView({
  posters, email, working, status, onReplace, onMerge, onCancel,
}: {
  posters: string[];
  email: string;
  working: boolean;
  status: string | null;
  onReplace: () => void;
  onMerge: () => void;
  onCancel: () => void;
}) {
  return (
    <AccountStage posters={posters}>
      <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
        Bu cihazdaki liste başka bir hesaba ait
      </h1>
      <p className="mt-5 leading-relaxed text-fg/80">
        <strong className="break-words text-fg">{email}</strong> ile giriş yaptın. Hangi listeyle devam edelim?
      </p>
      <div className="mt-8 grid gap-3">
        <button type="button" disabled={working} className={primary} onClick={onReplace}>Yalnızca bu hesabın listesini göster</button>
        <button type="button" disabled={working} className={secondary} onClick={onMerge}>İki listeyi birleştir</button>
        <button type="button" disabled={working} className="min-h-11 text-sm text-muted hover:text-fg" onClick={onCancel}>
          Vazgeç, çıkış yap
        </button>
      </div>
      {status && <p role="status" className="mt-4 text-sm text-amber-400">{status}</p>}
    </AccountStage>
  );
}
