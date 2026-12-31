import { accountsFor, currentUser, hasBearer } from "./auth";
import { rateLimit } from "./rate-limit";
import { USER_HEADER } from "../../shared/sync-protocol";

export const fail = (status: number, error: string, headers: HeadersInit = {}) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Hesap verisi isteyen uçların ortak denetimi; yazan isteklerde köken de aranır. */
export async function authorize(req: Request, bucket: "sync" | "photo" = "sync") {
  const config = await accountsFor(req);
  if (!config) return fail(503, "accounts_disabled");
  const limit = await rateLimit(req, bucket, 60, 60_000);
  if (!limit.ok) return fail(429, "rate_limited", { "Retry-After": String(limit.retryAfter) });
  const user = await currentUser(config, req);
  if (!user) return fail(401, "signed_out");
  // Başka sekmede hesap değiştiyse bu sekmenin verisi yanlış hesaba yazılmasın.
  if (req.headers.get(USER_HEADER) !== user.id) return fail(403, "user_mismatch");
  // Uygulama oturumu başlıkta taşır; başka bir site bu başlığı izinsiz ekleyemez.
  if (req.method !== "GET" && !hasBearer(req) && req.headers.get("origin") !== config.origin) return fail(403, "bad_origin");
  return { db: config.db, userId: user.id };
}
