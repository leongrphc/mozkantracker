import { authorize, fail } from "@/lib/account-request";
import { isCover, MAX_COVER_BYTES } from "@/lib/cover-format";

const headers = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const auth = await authorize(req);
  if (auth instanceof Response) return auth;
  const row = await auth.db
    .prepare("SELECT image FROM user_cover WHERE user_id = ?1")
    .bind(auth.userId)
    .first<{ image: string }>();
  if (!row) return new Response(null, { status: 204, headers });
  return new Response(row.image, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function PUT(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_COVER_BYTES) return fail(413, "too_large");
  const auth = await authorize(req);
  if (auth instanceof Response) return auth;
  const image = await req.text();
  if (image.length > MAX_COVER_BYTES) return fail(413, "too_large");
  if (!isCover(image)) return fail(400, "bad_image");
  await auth.db
    .prepare("INSERT INTO user_cover (user_id, image, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET image = ?2, updated_at = ?3")
    .bind(auth.userId, image, Date.now())
    .run();
  return new Response(null, { status: 204, headers });
}

export async function DELETE(req: Request) {
  const auth = await authorize(req);
  if (auth instanceof Response) return auth;
  await auth.db.prepare("DELETE FROM user_cover WHERE user_id = ?1").bind(auth.userId).run();
  return new Response(null, { status: 204, headers });
}
