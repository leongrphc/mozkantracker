import { accountsFor, currentUser } from "@/lib/auth";

const headers = { "Cache-Control": "no-store" };

/** Hesap sayfasının ihtiyacı: hesaplar açık mı, kim giriş yapmış. */
export async function GET(req: Request) {
  const config = await accountsFor(req);
  if (!config) return Response.json({ enabled: false, google: false, devLogin: false, user: null }, { headers });
  return Response.json(
    {
      enabled: true,
      google: Boolean(config.google),
      devLogin: config.devLogin,
      user: await currentUser(config, req),
    },
    { headers },
  );
}
