import { expect, test } from "@playwright/test";

const title = { id: 1, type: "tv", title: "Dark", status: "watching", poster: null, addedAt: 1, updatedAt: 1 };
const data = {
  list: {
    "tv:1": { ...title, genres: ["Dram"], watchedDate: "2025-01-02" },
    "movie:2": { ...title, id: 2, type: "movie", title: "Film", userRating: 9, watchedDate: "2024-01-02", status: "done" },
    "movie:3": { ...title, id: 3, type: "movie", title: "Tarihsiz", status: "done" },
  },
  watched: { "tv:1": ["s1e1"] },
  customLists: [{ id: "favorites", name: "Favorilerim", items: ["tv:1"], createdAt: 0 }],
};

test("recommends from favorites and reviews, including when one source fails", async ({ page }) => {
  await page.addInitScript((state) => localStorage.setItem("mozkantracker:v1", JSON.stringify(state)), data);
  const paths = new Set<string>();
  await page.route("**/api/tmdb?*", (route) => {
    const path = new URL(route.request().url()).searchParams.get("path")!;
    paths.add(path);
    if (path === "/movie/2") return route.fulfill({ status: 502 });
    return route.fulfill({ json: { id: 1, recommendations: { results: [
      { id: 1, name: "Dark" }, { id: 2, name: "Yeni dizi" }, { id: 2, name: "Tekrar" },
      { id: 3, media_type: "movie", title: "Tarihsiz" },
    ] } } });
  });
  await page.goto("/listem");
  await page.getByRole("button", { name: "Bana özel öner" }).click();
  const region = page.getByRole("region", { name: "Öneriler" });
  await expect(region.getByText("Dark ile benzer")).toBeVisible();
  await expect(region.getByRole("link")).toHaveCount(1);
  await expect(region.getByRole("link")).toHaveAttribute("href", "/tv/2");
  expect(paths).toEqual(new Set(["/movie/2", "/tv/1"]));
});

test("shows popular titles after a retry with no preferences", async ({ page }) => {
  let fail = true;
  await page.route("**/api/tmdb?*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("path")).toBe("/trending/all/week");
    return fail ? route.fulfill({ status: 503 }) : route.fulfill({
      json: { results: [{ id: 8, media_type: "movie", title: "Popüler" }] },
    });
  });
  await page.goto("/listem");
  await page.getByRole("button", { name: "Bana özel öner" }).click();
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByRole("heading", { name: "Haftanın popülerleri" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Öneriler" }).getByRole("link")).toHaveAttribute("href", "/movie/8");
});

for (const theme of ["cinema", "classic"]) {
  test(`charts and calendar views fit on mobile in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.addInitScript(({ theme, data }) => {
      localStorage.setItem("mozkantracker.design", theme);
      localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
    }, { theme, data });
    await page.route("**/api/progress?*", (route) => route.fulfill({ json: [{
      key: "tv:1", aired: ["s1e1", "s1e2"], status: "running",
      next: { season: 1, episode: 3, date: "2030-02-01", name: "Gelecek" },
    }] }));
    await page.goto("/listem");
    await page.getByRole("button", { name: "Grafikler" }).click();
    await expect(page.getByText("Ortalama puanın 9/10")).toBeVisible();
    await expect(page.getByText("Dram", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.goto("/takvim");
    await page.locator("summary").filter({ hasText: "Dark" }).click();
    await expect(page.getByRole("link", { name: /S1 B1.*İzlendi/ })).toHaveAttribute("href", "/tv/1/season/1#e1");
    await page.getByRole("button", { name: "Yaklaşanlar" }).click();
    await expect(page.getByText(/Gelecek/)).toBeVisible();
    await page.getByRole("button", { name: "İzleme geçmişi" }).click();
    const history = page.getByRole("list", { name: "İzleme geçmişi" });
    await expect(history.getByRole("link")).toHaveCount(2);
    await expect(history.getByRole("link").first()).toHaveAttribute("href", "/tv/1");
    await expect(history.locator("time").last()).toHaveAttribute("datetime", "2024-01-02");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
}
