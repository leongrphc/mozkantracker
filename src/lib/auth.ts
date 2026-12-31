import { cleanName } from "./account-name";
import { cloudflareEnv } from "./cloudflare-env";
import { APP_CLIENT_ID } from "../../shared/sync-protocol";

export interface D1 {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      run(): Promise<{ meta: { changes: number } }>;
    };
  };
}

interface AccountsConfig {
  db: D1;
  origin: string;
  secret: string;
  google: { clientId: string; clientSecret: string } | null;
  /** Yalnızca yerelde: Google anahtarı olmadan denemek için test girişi. */
  devLogin: boolean;
  /** Doluysa yalnızca bu adresler hesap açabilir (kademeli yayın). */
  allowedEmails: string[];
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Bu istek için hesap sistemi açık mı? Yalnızca sitenin kendi adresinde ve
 * localhost'ta açılır: PR önizlemeleri (*.workers.dev) canlı veritabanına
 * bağlı olduğundan orada bilerek kapalıdır.
 */
export function resolveAccounts(env: Record<string, unknown> | null, requestUrl: string): AccountsConfig | null {
  if (!env?.DB || text(env.ACCOUNTS_ENABLED) !== "1") return null;
  const secret = text(env.BETTER_AUTH_SECRET);
  if (secret.length < 32) return null;

  const url = new URL(requestUrl);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const site = text(env.NEXT_PUBLIC_SITE_URL);
  if (!local && (!site || url.host !== new URL(site).host)) return null;

  const clientId = text(env.GOOGLE_CLIENT_ID);
  const clientSecret = text(env.GOOGLE_CLIENT_SECRET);
  return {
    db: env.DB as D1,
    origin: local ? url.origin : new URL(site).origin,
    secret,
    google: clientId && clientSecret ? { clientId, clientSecret } : null,
    devLogin: local && text(env.ACCOUNTS_DEV_LOGIN) === "1",
    allowedEmails: text(env.ACCOUNTS_ALLOWED_EMAILS).toLowerCase().split(",").map((e) => e.trim()).filter(Boolean),
  };
}

export async function accountsFor(req: Request) {
  return resolveAccounts(await cloudflareEnv(), req.url);
}

export async function createAuth(config: AccountsConfig) {
  const [{ betterAuth }, { APIError }, { bearer }, { deviceAuthorization }] = await Promise.all([
    import("better-auth"), import("better-auth/api"),
    import("better-auth/plugins/bearer"), import("better-auth/plugins/device-authorization"),
  ]);
  return betterAuth({
    appName: "mozkantracker",
    baseURL: config.origin,
    basePath: "/api/auth",
    secret: config.secret,
    database: config.db as never,
    trustedOrigins: [config.origin],
    telemetry: { enabled: false },
    // Sınır route'ta, tüm Worker örnekleri arasında ortak sayaçla uygulanır.
    rateLimit: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    emailAndPassword: { enabled: config.devLogin },
    socialProviders: config.google ? { google: { ...config.google, prompt: "select_account" } } : {},
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 * 7, freshAge: 0 },
    account: { updateAccountOnSignIn: false },
    user: { deleteUser: { enabled: true } },
    // Uygulamalar kodla girer: kod sitede onaylanır, uygulama kendi oturumunu alır.
    plugins: [
      bearer(),
      deviceAuthorization({
        expiresIn: "10m",
        interval: "3s",
        verificationUri: `${config.origin}/hesap`,
        validateClient: (id) => id === APP_CLIENT_ID,
        // Yarım kalan denemeler tabloda birikmesin.
        onDeviceAuthRequest: async () => {
          await config.db.prepare('DELETE FROM "deviceCode" WHERE "expiresAt" < ?1').bind(new Date().toISOString()).run();
        },
      }),
    ],
    // Kullanmadığımız kişisel veriyi hiç yazma: Google jetonları, profil resmi, tarayıcı bilgisi.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (config.allowedEmails.length && !config.allowedEmails.includes(user.email.toLowerCase())) {
              throw new APIError("FORBIDDEN", { message: "signup_closed" });
            }
            return { data: { ...user, image: null } };
          },
        },
        update: {
          before: async (user) => {
            const name = user.name === undefined ? undefined : cleanName(user.name);
            if (name === null) throw new APIError("BAD_REQUEST", { message: "invalid_name" });
            // Profil resmi ayrı uçta, boyut sınırıyla tutulur; buraya yazılamaz.
            return { data: { ...user, ...(name && { name }), image: null } };
          },
        },
      },
      account: {
        create: {
          before: async (account) => ({
            data: { ...account, accessToken: null, refreshToken: null, idToken: null },
          }),
        },
      },
      session: {
        create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) },
      },
    },
  });
}

export const hasBearer = (req: Request) => /^bearer \S/i.test(req.headers.get("authorization") ?? "");

export async function currentUser(config: AccountsConfig, req: Request) {
  // Oturum bilgisi yoksa kütüphaneyi yüklemeye ve veritabanına sormaya gerek yok.
  if (!hasBearer(req) && !req.headers.get("cookie")?.includes("better-auth.session_token")) return null;
  const session = await (await createAuth(config)).api.getSession({ headers: req.headers });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
}
