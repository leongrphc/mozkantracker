// Cloudflare Workers'ın yerleşik modülü. Yalnızca Workers'ta (vinext derlemesi)
// yüklenir; Node'da (next start, vitest) rate-limit.ts onu hiç içe aktarmaz.
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
