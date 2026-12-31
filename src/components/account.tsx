"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Avatar } from "./avatar";
import { startAutoSync, useAccount } from "@/lib/account-sync";

/** Arka planda eşitler; giriş yapılmamışsa hiçbir istek atmaz. */
export function AccountSync() {
  useEffect(startAutoSync, []);
  return null;
}

/** Üst menüdeki hesap düğmesi: girişten sonra profil resmi ya da adın baş harfi. */
export function AccountButton({ className = "" }: { className?: string }) {
  const { user, avatar, error } = useAccount();
  const label = user ? `Hesabım (${user.name})` : "Hesap: giriş yap";
  return (
    <Link
      href="/hesap"
      prefetch={false}
      title={label}
      aria-label={error ? `${label}, eşitleme sorunu var` : label}
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition ${className}`}
    >
      {user ? (
        <Avatar user={user} image={avatar} className="size-6 rounded-full text-xs font-bold" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="h-5 w-5">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
        </svg>
      )}
      {error && <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-amber-400" />}
    </Link>
  );
}
