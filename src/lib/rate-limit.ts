interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Saniye cinsinden yeniden deneme süresi. */
  retryAfter: number;
}

export type RateLimitName = "tmdb-proxy" | "progress" | "subtitle" | "suggest" | "player-event";

/**
 * Her uç için wrangler.jsonc'daki `ratelimits` bağlaması. Sınırlar oradaki
 * `simple.limit` değerleriyle aynı tutulmalı.
 */
const CLOUDFLARE_BINDINGS: Record<RateLimitName, string> = {
  "tmdb-proxy": "RATE_LIMIT_TMDB",
  progress: "RATE_LIMIT_PROGRESS",
  subtitle: "RATE_LIMIT_SUBTITLE",
  suggest: "RATE_LIMIT_SUGGEST",
  "player-event": "RATE_LIMIT_PLAYER_EVENT",
};

export type Runtime = "cloudflare" | "other";

/** Cloudflare Workers kendini bu kullanıcı ajanıyla tanıtır. */
export function detectRuntime(): Runtime {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers"
    ? "cloudflare"
    : "other";
}

/**
 * İstemcinin IP adresi. Yalnızca barındırıcının kendisinin yazdığı başlıklara
 * güvenilir: Cloudflare'de `cf-connecting-ip`, Vercel'de `x-real-ip`.
 * `x-forwarded-for`'un ilk değerini istemci istediği gibi yazabilir; yalnızca
 * yerel geliştirmede son çaredir.
 */
export function clientIp(req: Request, runtime: Runtime = detectRuntime()): string {
  const h = req.headers;
  if (runtime === "cloudflare") return h.get("cf-connecting-ip")?.trim() || "unknown";
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0];
  return ip?.trim() || "unknown";
}

/**
 * Süreç içi (in-memory) sabit pencere hız sınırı. Her örnek kendi sayacını
 * tutar; Cloudflare bağlaması yoksa (yerel, Vercel) kullanılan yedektir.
 */
export function memoryRateLimit(
  id: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  let bucket = buckets.get(id);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(id, bucket);
  }
  bucket.count += 1;

  if (buckets.size > MAX_BUCKETS) {
    for (const [key, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(key);
    }
  }

  return {
    ok: bucket.count <= limit,
    limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

let workersEnv: Promise<Record<string, unknown> | null> | null = null;

function cloudflareEnv(): Promise<Record<string, unknown> | null> {
  workersEnv ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "cloudflare:workers")
    .then((mod) => (mod.env as Record<string, unknown>) ?? null)
    .catch(() => null);
  return workersEnv;
}

async function cloudflareLimiter(name: RateLimitName): Promise<RateLimitBinding | null> {
  if (detectRuntime() !== "cloudflare") return null;
  const binding = (await cloudflareEnv())?.[CLOUDFLARE_BINDINGS[name]];
  return binding && typeof (binding as RateLimitBinding).limit === "function"
    ? (binding as RateLimitBinding)
    : null;
}

/**
 * İstek başına hız sınırı. Cloudflare'de sayaç tüm örnekler arasında ortak
 * olan Rate Limiting bağlamasında tutulur; bağlama yoksa veya hata verirse
 * süreç içi sayaca düşülür.
 */
export async function rateLimit(
  req: Request,
  name: RateLimitName,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const ip = clientIp(req);
  const limiter = await cloudflareLimiter(name);
  if (limiter) {
    try {
      const { success } = await limiter.limit({ key: `${name}:${ip}` });
      return {
        ok: success,
        limit,
        remaining: success ? 1 : 0,
        retryAfter: Math.ceil(windowMs / 1000),
      };
    } catch {
      // bağlama geçici olarak yanıt vermezse yerel sayaca düş
    }
  }
  return memoryRateLimit(`${name}:${ip}`, limit, windowMs);
}
