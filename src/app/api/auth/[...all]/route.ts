import { accountsFor, createAuth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

async function handle(req: Request) {
  const config = await accountsFor(req);
  if (!config) return Response.json({ error: "accounts_disabled" }, { status: 503 });
  const limit = await rateLimit(req, "auth", 60, 60_000);
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }
  return (await createAuth(config)).handler(req);
}

export { handle as GET, handle as POST };
