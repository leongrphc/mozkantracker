"use client";

import { useSyncExternalStore } from "react";
import type { DesktopRelease, GitHubReleaseAsset } from "@/lib/releases";

type VisitorOs = "windows" | "macos" | "linux" | "other";

function detectOs(ua: string): VisitorOs {
  if (/windows|win32|win64/i.test(ua)) return "windows";
  if (/macintosh|mac os x/i.test(ua)) return "macos";
  if (/linux|x11/i.test(ua) && !/android/i.test(ua)) return "linux";
  return "other";
}

function subscribeNoop() {
  return () => {};
}

function getClientOs(): VisitorOs {
  return typeof navigator === "undefined" ? "other" : detectOs(navigator.userAgent);
}

function getServerOs(): VisitorOs {
  return "other";
}

function formatMb(bytes: number): string {
  if (!bytes) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadCards({ release }: { release: DesktopRelease }) {
  const os = useSyncExternalStore(subscribeNoop, getClientOs, getServerOs);

  const primaryAsset: { label: string; asset?: GitHubReleaseAsset } =
    os === "macos"
      ? { label: "macOS İçin İndir (.dmg)", asset: release.assets.mac }
      : os === "linux"
        ? {
            label: "Linux İçin İndir (.AppImage)",
            asset: release.assets.linuxAppImage ?? release.assets.linuxDeb,
          }
        : { label: "Windows İçin İndir (.exe)", asset: release.assets.windows };

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-accent/40 bg-surface p-6 text-center shadow-xl">
        <span className="inline-block rounded-full border border-accent/30 bg-accent/15 px-3 py-1 font-mono text-xs text-accent">
          Son Sürüm · v{release.version}
        </span>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {primaryAsset.asset ? (
            <a
              href={primaryAsset.asset.url}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110"
            >
              <span>{primaryAsset.label}</span>
              {primaryAsset.asset.size > 0 && (
                <span className="font-mono text-xs opacity-80">
                  ({formatMb(primaryAsset.asset.size)})
                </span>
              )}
            </a>
          ) : (
            <a
              href={release.pageUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110"
            >
              GitHub Releases Sayfasından İndir
            </a>
          )}
          <a
            href={release.pageUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-line bg-surface-2 px-5 py-3 text-sm text-fg transition hover:border-accent/50"
          >
            Tüm Sürümler & Değişiklikler
          </a>
        </div>

        <p className="mt-4 text-xs text-muted">
          Kurulduktan sonra yeni güncellemeler uygulama içinden (Ayarlar → Güncellemeleri Denetle) tek tıkla otomatik kurulur.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div
          className={`rounded-2xl border bg-surface p-5 ${
            os === "windows" ? "border-accent/60" : "border-line"
          }`}
        >
          <h2 className="font-display text-2xl text-fg">Windows</h2>
          <p className="mt-1 text-xs text-muted">Windows 10 / 11 (64-bit NSIS kurulum)</p>
          <div className="mt-4 space-y-2">
            {release.assets.windows ? (
              <a
                href={release.assets.windows.url}
                className="block rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-fg transition hover:border-accent hover:text-accent"
              >
                {release.assets.windows.name}
                {release.assets.windows.size > 0 && (
                  <span className="ml-1.5 text-muted">
                    ({formatMb(release.assets.windows.size)})
                  </span>
                )}
              </a>
            ) : (
              <a
                href={release.pageUrl}
                target="_blank"
                rel="noreferrer"
                className="block text-xs text-accent underline"
              >
                Release sayfasında kontrol et
              </a>
            )}
          </div>
        </div>

        <div
          className={`rounded-2xl border bg-surface p-5 ${
            os === "macos" ? "border-accent/60" : "border-line"
          }`}
        >
          <h2 className="font-display text-2xl text-fg">macOS</h2>
          <p className="mt-1 text-xs text-muted">Apple Silicon (M1–M4) & Intel (.dmg)</p>
          <div className="mt-4 space-y-2">
            {release.assets.macArm && (
              <a
                href={release.assets.macArm.url}
                className="block rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-fg transition hover:border-accent hover:text-accent"
              >
                Apple Silicon ({formatMb(release.assets.macArm.size)})
              </a>
            )}
            {release.assets.macIntel && (
              <a
                href={release.assets.macIntel.url}
                className="block rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-fg transition hover:border-accent hover:text-accent"
              >
                Intel x64 ({formatMb(release.assets.macIntel.size)})
              </a>
            )}
            {!release.assets.macArm && !release.assets.macIntel && (
              <a
                href={release.pageUrl}
                target="_blank"
                rel="noreferrer"
                className="block text-xs text-accent underline"
              >
                Release sayfasında kontrol et
              </a>
            )}
          </div>
        </div>

        <div
          className={`rounded-2xl border bg-surface p-5 ${
            os === "linux" ? "border-accent/60" : "border-line"
          }`}
        >
          <h2 className="font-display text-2xl text-fg">Linux</h2>
          <p className="mt-1 text-xs text-muted">AppImage (taşınabilir) & Debian / Ubuntu (.deb)</p>
          <div className="mt-4 space-y-2">
            {release.assets.linuxAppImage && (
              <a
                href={release.assets.linuxAppImage.url}
                className="block rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-fg transition hover:border-accent hover:text-accent"
              >
                AppImage ({formatMb(release.assets.linuxAppImage.size)})
              </a>
            )}
            {release.assets.linuxDeb && (
              <a
                href={release.assets.linuxDeb.url}
                className="block rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs font-medium text-fg transition hover:border-accent hover:text-accent"
              >
                Debian / Ubuntu .deb ({formatMb(release.assets.linuxDeb.size)})
              </a>
            )}
            {!release.assets.linuxAppImage && !release.assets.linuxDeb && (
              <a
                href={release.pageUrl}
                target="_blank"
                rel="noreferrer"
                className="block text-xs text-accent underline"
              >
                Release sayfasında kontrol et
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
