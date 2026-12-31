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
  expect((await request.put("/api/sync", { headers, data: '{"ş":1}' })).status()).toBe(200);
  expect((await request.put("/api/sync", { headers, data: "{}" })).status()).toBe(409);
  const saved = await request.get("/api/sync", { headers });
  expect(saved.headers()["x-sync-rev"]).toBe("1");
  expect(await saved.text()).toBe('{"ş":1}');
  expect((await request.get("/api/sync", { headers: { ...headers, "x-sync-rev": "1" } })).status()).toBe(204);
});

test("kapak yüklenir, öbür cihazda görünür, sahneyle değişir ve kaldırılır", async ({ browser }) => {
  const scene = "https://image.tmdb.org/t/p/w780/sahne.jpg";
  const phone = await device(browser, { "tv:1": { ...show(1, "Dark"), backdrop: scene } });
  await login(phone, "A");
  await synced(phone);
  const png = await phone.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 1500;
    const ctx = canvas.getContext("2d")!;
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `hsl(${i * 37} 80% 50%)`;
      ctx.fillRect((i * 151) % 3000, (i * 89) % 1500, 300, 200);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const cover = (page: Page) => page.locator("main section img").first();
  const input = 'input[type="file"]';

  await phone.getByRole("button", { name: "Kapak fotoğrafı ekle" }).click();
  await phone.locator(input).setInputFiles({ name: "not.png", mimeType: "image/png", buffer: Buffer.from("resim değil") });
  await expect(phone.getByRole("alert").filter({ hasText: "Bu dosya açılamadı" })).toBeVisible();
  await phone.locator(input).setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await expect(cover(phone)).toHaveAttribute("src", /^data:image\/webp/);

  const pc = await device(browser, null);
  await login(pc, "A");
  await expect(cover(pc)).toHaveAttribute("src", /^data:image\/webp/);
  await pc.getByRole("button", { name: "Kapağı değiştir" }).click();
  await pc.getByRole("button", { name: "Dark sahnesini kapak yap" }).click();
  await expect(cover(pc)).toHaveAttribute("src", /sahne\.jpg/);
  await pc.reload();
  await pc.getByRole("button", { name: "Kapağı değiştir" }).click();
  await pc.getByRole("button", { name: "Kapağı kaldır" }).click();
  await expect(pc.getByRole("button", { name: "Kapak fotoğrafı ekle" })).toBeVisible();
});

test("kapak ucu yalnızca küçültülmüş resmi ve bilinen görsel adreslerini kabul eder", async ({ request, baseURL }) => {
  const origin = baseURL!;
  expect((await request.get("/api/cover")).status()).toBe(401);
  await request.post("/api/account/dev-login", { headers: { origin }, data: { who: "a" } });
  const { user } = await (await request.get("/api/account")).json();
  const headers = { origin, "x-sync-user": user.id, "content-type": "text/plain" };
  const put = async (data: string, extra = {}) => (await request.put("/api/cover", { headers: { ...headers, ...extra }, data })).status();
  expect(await put("data:image/svg+xml;base64,PHN2Zz4=")).toBe(400);
  expect(await put("https://evil.example/a.jpg")).toBe(400);
  expect(await put("data:image/webp;base64,AAAA", { "x-sync-user": "baska" })).toBe(403);
  expect(await put("data:image/webp;base64,AAAA", { origin: "https://evil.example" })).toBe(403);
  expect(await put("data:image/webp;base64,AAAA")).toBe(204);
  const avatar = async (data: string) => (await request.put("/api/avatar", { headers, data })).status();
  expect(await avatar("https://image.tmdb.org/t/p/w780/a.jpg")).toBe(400);
  expect(await avatar("data:image/svg+xml;base64,PHN2Zz4=")).toBe(400);
  expect(await avatar("data:image/webp;base64,AAAA")).toBe(204);
});

test("profil resmi yüklenir, menüde ve öbür cihazda görünür, kaldırınca gider", async ({ browser }) => {
  const phone = await device(browser, null);
  await login(phone, "A");
  await synced(phone);
  const png = await phone.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#2a9d8f";
    ctx.fillRect(0, 0, 900, 1600);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const menu = (page: Page) => page.getByRole("link", { name: /^Hesabım/ }).locator("img");

  await phone.getByRole("button", { name: "Profil resmi ekle" }).click();
  await phone.locator('input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await expect(menu(phone)).toHaveAttribute("src", /^data:image\/webp/);
  expect(await menu(phone).evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([256, 256]);
  await phone.goto("/listem");
  await expect(menu(phone)).toBeVisible();

  const pc = await device(browser, null);
  await login(pc, "A");
  await expect(menu(pc)).toBeVisible();
  await pc.getByRole("button", { name: "Profil resmini değiştir" }).click();
  await pc.getByRole("button", { name: "Resmi kaldır" }).click();
  await expect(menu(pc)).toHaveCount(0);

  await phone.goto("/hesap");
  await expect(phone.getByRole("button", { name: "Profil resmi ekle" })).toBeEnabled();
  await expect(menu(phone)).toHaveCount(0);
});

test("ad değişir, öbür cihaza geçer; uygunsuz ad ve resim kabul edilmez", async ({ browser }) => {
  const phone = await device(browser, null);
  await login(phone, "A");
  await synced(phone);
  const pc = await device(browser, null);
  await login(pc, "A");
  await synced(pc);

  await phone.getByRole("button", { name: "Adını değiştir" }).click();
  await phone.getByRole("textbox").fill("   ");
  await expect(phone.getByRole("button", { name: "Kaydet" })).toBeDisabled();
  await phone.getByRole("textbox").fill("  Çağrı   Işık ");
  await phone.getByRole("button", { name: "Kaydet" }).click();
  await expect(phone.getByRole("heading", { level: 1, name: "Çağrı Işık" })).toBeVisible();
  await pc.reload();
  await expect(pc.getByRole("heading", { level: 1, name: "Çağrı Işık" })).toBeVisible();

  const update = (data: object) => phone.evaluate(async (body) => (await fetch("/api/auth/update-user", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  })).status, data);
  expect(await update({ name: "a".repeat(41) })).toBe(400);
  await update({ image: "https://evil.example/a.jpg" });
  const session = await phone.evaluate(async () => (await fetch("/api/auth/get-session")).json());
  expect(session.user).toMatchObject({ name: "Çağrı Işık", image: null });
});

test("takvim, zevk ve yıl özeti listeden çıkar; türler listeyi değiştirmeden tamamlanır", async ({ browser }) => {
  const page = await device(browser, null);
  await page.route(/\/api\/tmdb\?/, (route) => route.fulfill({ json: { genres: [{ id: 1, name: "Gizem" }] } }));
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const event = (id: string, episodeKey: string, watchedDate: string) => ({ id, itemKey: "tv:1", episodeKey, watchedDate, updatedAt: 1 });
  const state = {
    version: 3, list: { "tv:1": { ...show(1, "Dark"), userRating: 9 }, "tv:2": show(2, "Lost"), "tv:3": show(3, "Fargo") }, watched: { "tv:1": ["s1e1", "s1e2", "s1e3"] },
    watchEvents: [event("a", "s1e1", yesterday), event("b", "s1e2", today)], progress: {}, customLists: [],
  };
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(state)]);
  await page.reload();
  await login(page, "A");
  await synced(page);
  await expect(page.getByText("Son bir yılda 2 gün izledin. En uzun serin 2 gün, şu anki serin 2 gün.")).toBeVisible();
  await expect(page.getByText(/Toplu işaretlediğin sezonların/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Gizem" })).toBeVisible();
  await expect(page.getByText("9/10")).toBeVisible();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).list["tv:1"].genres, KEY)).toBeUndefined();

  await page.getByRole("button", { name: "Paylaşım resmi hazırla" }).click();
  const picture = page.getByRole("img", { name: `${today.slice(0, 4)} izleme özeti resmi` });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => img.decode().then(() => [img.naturalWidth, img.naturalHeight]))).toEqual([1080, 1920]);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Resmi indir" }).click();
  expect((await download).suggestedFilename()).toBe(`mozkantracker-${today.slice(0, 4)}.jpg`);
});

// Sonda durmalı: gövde okunmadan reddedilince yerel geliştirme sunucusu bunu ara sıra
// 500 olarak iletiyor ve hata katmanını sonraki sayfada gösteriyor.
test("çok büyük gövde kaydedilmez", async ({ request, baseURL }) => {
  const origin = baseURL!;
  await request.post("/api/account/dev-login", { headers: { origin }, data: { who: "a" } });
  const { user } = await (await request.get("/api/account")).json();
  const headers = { origin, "x-sync-user": user.id, "x-sync-rev": "0", "content-type": "text/plain" };
  for (const [path, size] of [["cover", 430_000], ["avatar", 61_000], ["sync", 1_000_100]] as const) {
    const data = path === "sync" ? `{"a":"${"x".repeat(size)}"}` : `data:image/webp;base64,${"A".repeat(size)}`;
    await expect.poll(async () => (await request.put(`/api/${path}`, { headers, data })).status()).toBe(413);
    // Kayıt yok: eşitleme 404, fotoğraf uçları 204 döner.
    expect((await request.get(`/api/${path}`, { headers })).status()).toBe(path === "sync" ? 404 : 204);
  }
});
