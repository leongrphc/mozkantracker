import { authorize, fail } from "@/lib/account-request";
import { MAX_SYNC_BYTES, REV_HEADER } from "../../../../shared/sync-protocol";

// Sunucu listeyi yorumlamaz: metni olduğu gibi saklar ve geri verir. Doğrulama
// ve birleştirme tarayıcıdadır; böylece istek başına işlemci süresi çok düşük kalır.

function parseRev(value: string | null) {
  return value !== null && /^\d{1,15}$/.test(value) ? Number(value) : null;
}

export async function GET(req: Request) {
  const auth = await authorize(req);
  if (auth instanceof Response) return auth;
  const known = parseRev(req.headers.get(REV_HEADER));
  const row = await auth.db
    .prepare("SELECT rev, CASE WHEN rev = ?2 THEN NULL ELSE data END AS data FROM user_state WHERE user_id = ?1")
    .bind(auth.userId, known ?? -1)
    .first<{ rev: number; data: string | null }>();
  if (!row) return fail(404, "empty");
  const headers = { "Cache-Control": "no-store", [REV_HEADER]: String(row.rev) };
  if (row.data === null) return new Response(null, { status: 204, headers });
  return new Response(row.data, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}

export async function PUT(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_SYNC_BYTES) return fail(413, "too_large");
  const auth = await authorize(req);
  if (auth instanceof Response) return auth;
  const base = parseRev(req.headers.get(REV_HEADER));
  if (base === null) return fail(400, "bad_rev");
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_SYNC_BYTES) return fail(413, "too_large");
  const data = new TextDecoder().decode(bytes);
  if (!data.startsWith("{") || !data.endsWith("}")) return fail(400, "bad_body");

  const now = Date.now();
  const result = base === 0
    ? await auth.db
        .prepare("INSERT INTO user_state (user_id, rev, data, updated_at) VALUES (?1, 1, ?2, ?3) ON CONFLICT (user_id) DO NOTHING")
        .bind(auth.userId, data, now)
        .run()
    : await auth.db
        .prepare("UPDATE user_state SET rev = rev + 1, data = ?2, updated_at = ?3 WHERE user_id = ?1 AND rev = ?4")
        .bind(auth.userId, data, now, base)
        .run();
  if (result.meta.changes === 0) return fail(409, "conflict");
  return Response.json({ rev: base + 1 }, { headers: { "Cache-Control": "no-store" } });
}
