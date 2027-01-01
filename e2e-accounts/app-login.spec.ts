import { expect, test, type APIRequestContext } from "@playwright/test";

const CLIENT = "mozkantracker-app";

async function removeTestAccount(request: APIRequestContext, origin: string, who: "a" | "b") {
  await request.post("/api/account/dev-login", { headers: { origin }, data: { who } });
  await request.post("/api/auth/delete-user", { headers: { origin }, data: {} });
}

test.afterEach(async ({ playwright, baseURL }) => {
  for (const who of ["a", "b"] as const) {
    const request = await playwright.request.newContext({ baseURL });
    await removeTestAccount(request, baseURL!, who);
    await request.dispose();
  }
});

test("uygulama kodla girer, listeyi eşitler, çıkınca anahtarı ölür", async ({ browser, playwright, baseURL }) => {
  const app = await playwright.request.newContext({ baseURL });
  const start = () => app.post("/api/auth/device/code", { data: { client_id: CLIENT } });
  const poll = (device_code: string) => app.post("/api/auth/device/token", {
    data: { client_id: CLIENT, device_code, grant_type: "urn:ietf:params:oauth:grant-type:device_code" },
  });

  expect((await app.post("/api/auth/device/code", { data: { client_id: "baska" } })).status()).toBe(400);
  const code = await (await start()).json();
  expect(code.verification_uri_complete).toBe(`${baseURL}/hesap?user_code=${code.user_code}`);
  expect((await (await poll(code.device_code)).json()).error).toBe("authorization_pending");

  // Giriş yapılmamış tarayıcı: kod girişten sonra da kaybolmaz.
  const page = await (await browser.newContext()).newPage();
  await page.goto(code.verification_uri_complete);
  await expect(page.getByText("Uygulamayı bağlamak için önce giriş yap.")).toBeVisible();
  await page.getByRole("button", { name: "Test A ile gir" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toHaveValue(`${code.user_code.slice(0, 4)}-${code.user_code.slice(4)}`);
  await dialog.getByRole("button", { name: "Kod aynı, bağla" }).click();
  await expect(page.getByText("Uygulama bağlandı")).toBeVisible();
  await page.getByRole("button", { name: "Tamam" }).click();
  await expect(page).toHaveURL(/\/hesap$/);

  await page.waitForTimeout(3100); // sunucunun istediği bekleme aralığı
  const granted = await poll(code.device_code);
  expect(granted.status()).toBe(200);
  const { access_token } = await granted.json();
  // Aynı kod ikinci kez oturum vermez.
  expect((await poll(code.device_code)).status()).toBe(400);

  const authorization = `Bearer ${access_token}`;
  const { user } = await (await app.get("/api/account", { headers: { authorization } })).json();
  expect(user.email).toBe("test-a@example.test");
  const headers = { authorization, "x-sync-user": user.id, "x-sync-rev": "0" };
  const first = await app.get("/api/sync", { headers });
  expect([200, 404]).toContain(first.status());
  const rev = first.headers()["x-sync-rev"] ?? "0";
  const list = { "tv:9": { id: 9, type: "tv", title: "Uygulamadan", poster: null, status: "plan", addedAt: 1, updatedAt: 1 } };
  const body = JSON.stringify({ version: 3, list, watched: {}, watchEvents: [], progress: {}, customLists: [] });
  expect((await app.put("/api/sync", { headers: { ...headers, "x-sync-rev": rev }, data: body })).status()).toBe(200);
  expect((await app.get("/api/sync", { headers: { ...headers, "x-sync-user": "baska" } })).status()).toBe(403);
  expect((await app.get("/api/sync", { headers: { ...headers, authorization: "Bearer uydurma" } })).status()).toBe(401);

  await page.getByRole("button", { name: "Şimdi eşitle" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("mozkantracker:v1"))).toContain("Uygulamadan");

  // Uygulamadaki profil sayfası resmi ve kapağı aynı oturumla okur.
  const photo = "data:image/webp;base64,AAAA";
  const saved = await page.request.put("/api/avatar", { headers: { origin: baseURL!, "x-sync-user": user.id, "content-type": "text/plain" }, data: photo });
  expect(saved.status()).toBe(204);
  expect(await (await app.get("/api/avatar", { headers })).text()).toBe(photo);
  expect((await app.get("/api/cover", { headers })).status()).toBe(204);

  expect((await app.post("/api/auth/sign-out", { headers: { authorization }, data: {} })).status()).toBe(200);
  expect((await app.get("/api/sync", { headers })).status()).toBe(401);
  // Uygulamanın çıkışı sitedeki oturuma dokunmaz.
  expect((await (await page.request.get("/api/account")).json()).user?.id).toBe(user.id);
  await app.dispose();
});

test("reddedilen ve geçersiz kod oturum vermez", async ({ browser, playwright, baseURL }) => {
  const app = await playwright.request.newContext({ baseURL });
  const code = await (await app.post("/api/auth/device/code", { data: { client_id: CLIENT } })).json();
  const page = await (await browser.newContext()).newPage();
  await page.goto("/hesap");
  await page.getByRole("button", { name: "Test B ile gir" }).click();
  await page.getByRole("button", { name: "Kod gir" }).click();
  await page.getByRole("textbox").fill("abcd efgh");
  await page.getByRole("button", { name: "Kod aynı, bağla" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "geçersiz" })).toBeVisible();

  await page.goto(code.verification_uri_complete);
  await page.getByRole("button", { name: "Bu ben değilim" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const denied = await app.post("/api/auth/device/token", {
    data: { client_id: CLIENT, device_code: code.device_code, grant_type: "urn:ietf:params:oauth:grant-type:device_code" },
  });
  expect((await denied.json()).error).toBe("access_denied");
  await app.dispose();
});
