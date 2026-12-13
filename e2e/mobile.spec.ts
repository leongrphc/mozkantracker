import { expect, test } from "@playwright/test";

for (const design of ["cinema", "classic"]) {
  test(`mobile navigation and search fit a narrow screen in ${design}`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem("mozkantracker.design", theme), design);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/listem");
    const menu = page.getByRole("navigation", { name: "Mobil menü" });
    await expect(menu.locator('[aria-current="page"]')).toHaveText("Listem");
    const search = page.getByRole("combobox", { name: "Dizi veya film ara" });
    await search.focus();
    await expect(search).toBeVisible();
    await expect.poll(() => search.evaluate((input) => input.clientWidth)).toBeGreaterThan(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await menu.getByRole("link", { name: "Takvim" }).click();
    await expect(menu.locator('[aria-current="page"]')).toHaveText("Takvim");
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(menu).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Ana menü" })).toBeVisible();
  });
}
