import { drag, expect, longPress, test } from "./fixtures";

test.beforeEach(async ({ page, tmdb }) => {
  void tmdb;
  await page.goto("/");
  await expect(page.locator("[data-card]").first()).toBeVisible();
});

test("uses the iPhone layout: bottom tab bar, no window controls, no sideways scroll", async ({ page }) => {
  const tabs = page.getByRole("navigation", { name: "Sekmeler" });
  await expect(tabs).toBeVisible();
  await expect(tabs.locator('[aria-current="page"]')).toContainText("Ana Sayfa");
  expect(await page.evaluate(() => document.documentElement.dataset.platform)).toBe("ios");
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
});

test("long-pressing a card opens the action sheet instead of the details", async ({ page }) => {
  const card = page.locator("[data-card]").filter({ hasText: "Severance" }).first();
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await longPress(page, box.x + box.width / 2, box.y + box.height / 2);

  const sheet = page.locator("[data-sheet-panel]");
  await expect(sheet).toContainText("Severance");
  await sheet.getByRole("button", { name: "İzleyeceklerime Ekle" }).click();
  await expect(sheet).toBeHidden();

  await longPress(page, box.x + box.width / 2, box.y + box.height / 2);
  await expect(sheet.getByRole("button", { name: "Listeden Çıkar" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Favorilere Ekle" })).toBeVisible();
});

test("a short tap still opens the card", async ({ page }) => {
  await page.locator("[data-card]").filter({ hasText: "Arrival" }).first().locator("button").first().tap();
  await expect(page.locator("[data-sheet-panel]")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Arrival" })).toBeVisible();
  await page.getByRole("button", { name: "Geri" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Arrival" })).toHaveCount(0);
  await expect(page.locator("[data-card]").filter({ hasText: "Severance" }).first()).toBeVisible();
});

test("pulling down at the top of home reloads it", async ({ page, tmdb }) => {
  const trending = () => tmdb.paths.filter((p) => p === "/trending/all/week").length;
  // Geliştirme modunda StrictMode ilk yüklemeyi iki kez yapabilir: sayı oturunca ölç.
  await page.waitForLoadState("networkidle");
  const before = trending();
  await drag(page, { x: 195, y: 160 }, { x: 195, y: 520 });
  await expect.poll(trending).toBe(before + 1);

  // Kısa bir çekme yenilemez.
  await page.waitForLoadState("networkidle");
  await drag(page, { x: 195, y: 160 }, { x: 195, y: 230 });
  await page.waitForTimeout(300);
  expect(trending()).toBe(before + 1);
});

test("settings on iPhone hide desktop-only options", async ({ page }) => {
  await page.getByRole("navigation", { name: "Sekmeler" }).getByRole("button", { name: "Daha" }).tap();
  await page.locator("[data-sheet-panel]").getByRole("button", { name: "Ayarlar" }).tap();
  await expect(page.getByText("Gizlilik", { exact: true })).toBeVisible();
  await expect(page.getByText("Panik Tuşu", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Discord", { exact: false })).toHaveCount(0);

  await page.getByRole("button", { name: "Tanılama bilgisini kopyala" }).tap();
  await expect(page.locator("textarea[readonly]")).toHaveValue(/mozkantracker \(tarayıcı\)[\s\S]*Arayüz: tr/);
});

// İki tasarımın ana sayfası farklı rafları gösterdiği için açılan dizi de farklı.
for (const [design, series] of [["cinema", "Severance"], ["classic", "Dark"]]) {
  test(`a long episode name keeps every play button on screen (${design})`, async ({ page }, info) => {
    await page.addInitScript((d) => localStorage.setItem("mozkantracker.desktop.design", d), design);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await page.locator("[data-card]").filter({ hasText: series }).first().locator("button").first().tap();
    await expect(page.getByText("Upuzun Bir Bölüm Adı")).toBeVisible();

    const rows = page.locator("[data-episode]");
    await expect(rows).toHaveCount(2);
    await rows.last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("rows.png") });
    for (const row of await rows.all()) {
      // Gövde yatay taşmayı kırptığı için scrollWidth değil, düğmenin kendi konumu ölçülür.
      const box = (await row.getByRole("button", { name: "İzle", exact: true }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(375);
    }
    // Düğmeler başlığı da ezmemeli: uzun isim satırın çoğunu kaplar.
    expect((await rows.last().locator("p").first().boundingBox())!.width).toBeGreaterThan(200);
  });
}
