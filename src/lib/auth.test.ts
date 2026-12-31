import { expect, it } from "vitest";
import { resolveAccounts } from "./auth";

const env = {
  DB: {}, ACCOUNTS_ENABLED: "1", BETTER_AUTH_SECRET: "x".repeat(32),
  NEXT_PUBLIC_SITE_URL: "https://watch.mozkan.com.tr", ACCOUNTS_DEV_LOGIN: "1",
};
const SITE = "https://watch.mozkan.com.tr/api/account";

it("yalnızca sitenin kendi adresinde ve localhost'ta açılır", () => {
  expect(resolveAccounts(env, SITE)?.origin).toBe("https://watch.mozkan.com.tr");
  expect(resolveAccounts(env, "http://localhost:3001/api/account")?.origin).toBe("http://localhost:3001");
  expect(resolveAccounts(env, "https://abc-watch-mozkan.x.workers.dev/api/account")).toBeNull();
  expect(resolveAccounts(env, "https://localhost.evil.com/api/account")).toBeNull();
});

it("test girişi canlıda ayar açık kalsa bile kapalıdır", () => {
  expect(resolveAccounts(env, SITE)?.devLogin).toBe(false);
  expect(resolveAccounts(env, "http://localhost:3001/x")?.devLogin).toBe(true);
  expect(resolveAccounts({ ...env, ACCOUNTS_DEV_LOGIN: "" }, "http://localhost:3001/x")?.devLogin).toBe(false);
});

it("kapatma ayarı, eksik veritabanı ya da kısa anahtar hesapları kapatır", () => {
  expect(resolveAccounts(null, SITE)).toBeNull();
  expect(resolveAccounts({ ...env, ACCOUNTS_ENABLED: "0" }, SITE)).toBeNull();
  expect(resolveAccounts({ ...env, DB: undefined }, SITE)).toBeNull();
  expect(resolveAccounts({ ...env, BETTER_AUTH_SECRET: "kisa" }, SITE)).toBeNull();
});
