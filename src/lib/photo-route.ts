import { authorize, fail } from "./account-request";

const headers = { "Cache-Control": "no-store" };

/** Hesap başına tek fotoğraf tutan uç: oku, değiştir, sil. */
export function photoRoute(table: "user_cover" | "user_avatar", maxBytes: number, isValid: (value: string) => boolean) {
  return {
    async GET(req: Request) {
      const auth = await authorize(req, "photo");
      if (auth instanceof Response) return auth;
      const row = await auth.db
        .prepare(`SELECT image FROM ${table} WHERE user_id = ?1`)
        .bind(auth.userId)
        .first<{ image: string }>();
      if (!row) return new Response(null, { status: 204, headers });
      return new Response(row.image, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
    },

    async PUT(req: Request) {
      if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return fail(413, "too_large");
      const auth = await authorize(req, "photo");
      if (auth instanceof Response) return auth;
      const image = await req.text();
      if (image.length > maxBytes) return fail(413, "too_large");
      if (!isValid(image)) return fail(400, "bad_image");
      await auth.db
        .prepare(`INSERT INTO ${table} (user_id, image, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET image = ?2, updated_at = ?3`)
        .bind(auth.userId, image, Date.now())
        .run();
      return new Response(null, { status: 204, headers });
    },

    async DELETE(req: Request) {
      const auth = await authorize(req, "photo");
      if (auth instanceof Response) return auth;
      await auth.db.prepare(`DELETE FROM ${table} WHERE user_id = ?1`).bind(auth.userId).run();
      return new Response(null, { status: 204, headers });
    },
  };
}
