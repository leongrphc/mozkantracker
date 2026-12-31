import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

const show = (id: number, title: string) => ({ id, type: "tv", title, poster: null, status: "watching", addedAt: 1, updatedAt: 1 });
const KEY = "mozkantracker:v1";

/** Ayrı depolu tarayıcı: ikinci cihaz. */
async function device(browser: Browser, list: Record<string, unknown> | null) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/hesap");
  if (list) await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify({ list, watched: {} })]);
  await page.reload();
  return page;
}

const login = async (page: Page, who: "A" | "B") => {
  await page.getByRole("button", { name: `Test ${who} ile gir` }).click();
};
const synced = (page: Page) => expect(page.getByText(/^Son eşitleme:/)).toBeVisible();
const titles = (page: Page) =>
  page.evaluate((k) => Object.values(JSON.parse(localStorage.getItem(k) ?? '{"list":{}}').list as Record<string, { title: string }>)
    .map((i) => i.title).sort(), KEY);
const sync = async (page: Page) => {
  const done = page.waitForResponse((r) => r.url().endsWith("/api/sync"));
  await page.getByRole("button", { name: "Şimdi eşitle" }).click();
  await done;
  await synced(page);
};
const deleteAccount = async (page: Page) => {
  await page.getByRole("button", { name: "Hesabımı sil" }).click();
  await page.getByRole("button", { name: "Hesabımı kalıcı olarak sil" }).click();
  await expect(page.getByText(/sunucudaki listen silindi/)).toBeVisible();
};

/** Test hesaplarını siler; elle denerken önceki testin verisi karşına çıkmasın. */
async function removeTestAccounts({ request, baseURL }: { request: APIRequestContext; baseURL?: string }) {
  const headers = { origin: baseURL! };
  for (const who of ["a", "b"]) {
    expect((await request.post("/api/account/dev-login", { headers, data: { who } })).ok()).toBe(true);
    expect((await request.post("/api/auth/delete-user", { headers, data: {} })).ok()).toBe(true);
  }
}
test.beforeEach(({ request, baseURL }) => removeTestAccounts({ request, baseURL }));
test.afterEach(({ request, baseURL }) => removeTestAccounts({ request, baseURL }));

test("iki cihaz eşitlenir, silme taşınır, hesap silinince yerel liste kalır", async ({ browser }) => {
  const phone = await device(browser, { "tv:1": show(1, "Dark") });
  const pc = await device(browser, { "tv:2": show(2, "Lost") });
  await login(phone, "A");
  await synced(phone);
  await login(pc, "A");
  await synced(pc);
  expect(await titles(pc)).toEqual(["Dark", "Lost"]);
  await sync(phone);
  await expect.poll(() => titles(phone)).toEqual(["Dark", "Lost"]);

  // Telefonda Listem'den sil; değişiklik kendiliğinden (15 sn) gider.
  const pushed = phone.waitForResponse((r) => r.url().endsWith("/api/sync") && r.request().method() === "PUT");
  await phone.clock.install();
  await phone.goto("/listem");
  await phone.getByRole("button", { name: "Dark listeden çıkar" }).click();
  await phone.clock.fastForward(16_000);
  expect((await pushed).status()).toBe(200);
  await sync(pc);
  await expect.poll(() => titles(pc)).toEqual(["Lost"]);

  await deleteAccount(pc);
  expect(await titles(pc)).toEqual(["Lost"]);
  // Silinen hesabın öbür cihazdaki oturumu da biter.
  await phone.goto("/hesap");
  await expect(phone.getByRole("button", { name: "Test A ile gir" })).toBeVisible();
  expect(await titles(phone)).toEqual(["Lost"]);
});

test("başka hesapla girişte listeler sorulmadan karışmaz; ortak cihazda liste silinir", async ({ browser }) => {
  const page = await device(browser, { "tv:1": show(1, "Dark") });
  await login(page, "A");
  await synced(page);
  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await page.getByRole("button", { name: "Kalsın, çıkış yap" }).click();
  await login(page, "B");
  await expect(page.getByText("Bu cihazdaki liste başka bir hesaba ait")).toBeVisible();
  await page.getByRole("button", { name: "Yalnızca bu hesabın listesini göster" }).click();
  await synced(page);
  expect(await titles(page)).toEqual([]);

  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await page.getByRole("button", { name: "Cihazdan sil, çıkış yap" }).click();
  await login(page, "A");
  await synced(page);
  expect(await titles(page)).toEqual(["Dark"]);
});

test("ziyaretçi hesap isteği üretmez", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const calls: string[] = [];
  page.on("request", (r) => { if (/\/api\/(sync|account|auth)/.test(r.url())) calls.push(r.url()); });
  await page.goto("/listem");
  await page.waitForTimeout(1500);
  expect(calls).toEqual([]);
});

test("uç korumaları: oturumsuz, yanlış hesap, yabancı köken, büyük gövde, eski sürüm", async ({ request, baseURL }) => {
  const origin = baseURL!;
  expect((await request.get("/api/sync")).status()).toBe(401);
  expect((await request.post("/api/account/dev-login", { headers: { origin: "https://evil.example" }, data: { who: "a" } })).ok()).toBe(false);
  await request.post("/api/account/dev-login", { headers: { origin }, data: { who: "a" } });
  const { user } = await (await request.get("/api/account")).json();
  const headers = { origin, "x-sync-user": user.id, "x-sync-rev": "0" };
  expect((await request.get("/api/sync", { headers })).status()).toBe(404);
  expect((await request.put("/api/sync", { headers: { ...headers, "x-sync-user": "baska" }, data: "{}" })).status()).toBe(403);
  expect((await request.put("/api/sync", { headers: { ...headers, origin: "https://evil.example" }, data: "{}" })).status()).toBe(403);
  expect((await request.put("/api/sync", { headers, data: `{"a":"${"x".repeat(1_000_001)}"}` })).status()).toBe(413);
  expect((await request.put("/api/sync", { headers, data: '{"ş":1}' })).status()).toBe(200);
  expect((await request.put("/api/sync", { headers, data: "{}" })).status()).toBe(409);
  const saved = await request.get("/api/sync", { headers });
  expect(saved.headers()["x-sync-rev"]).toBe("1");
  expect(await saved.text()).toBe('{"ş":1}');
  expect((await request.get("/api/sync", { headers: { ...headers, "x-sync-rev": "1" } })).status()).toBe(204);
});
