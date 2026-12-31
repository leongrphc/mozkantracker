export type Runtime = "cloudflare" | "other";

/** Cloudflare Workers kendini bu kullanıcı ajanıyla tanıtır. */
export function detectRuntime(): Runtime {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers"
    ? "cloudflare"
    : "other";
}

let workersEnv: Promise<Record<string, unknown> | null> | null = null;

/** Worker bağlamaları (D1, hız sınırı) ve gizli değişkenler; Node'da null. */
export function cloudflareEnv(): Promise<Record<string, unknown> | null> {
  if (detectRuntime() !== "cloudflare") return Promise.resolve(null);
  workersEnv ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "cloudflare:workers")
    .then((mod) => (mod.env as Record<string, unknown>) ?? null)
    .catch(() => null);
  return workersEnv;
}
