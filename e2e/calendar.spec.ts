import { expect, test } from "@playwright/test";

test("calendar retries only unavailable shows beyond the first batch", async ({ page }) => {
  await page.addInitScript(() => {
    const list = Object.fromEntries(Array.from({ length: 61 }, (_, index) => {
      const id = index + 1;
      return [`tv:${id}`, {
        id, type: "tv", title: `Dizi ${id}`, status: "watching", poster: null,
        addedAt: 1, updatedAt: 1,
      }];
    }));
    localStorage.setItem("mozkantracker:v1", JSON.stringify({ list, watched: {} }));
  });
  let fail = true;
  const requests: string[][] = [];
  await page.route("**/api/progress?*", (route) => {
    const keys = new URL(route.request().url()).searchParams.get("keys")!.split(",");
    requests.push(keys);
    if (fail && keys.length === 1) return route.fulfill({ status: 429 });
    return route.fulfill({
      json: keys.map((key) => ({
        key, aired: key === "tv:1" || keys.length === 1 ? ["s1e1"] : [],
        next: null, status: "ended",
      })),
    });
  });
  await page.goto("/takvim");
  await expect(page.getByText("1 dizinin yayın bilgileri alınamadı.")).toBeVisible();
  await expect(page.getByText("Dizi 1", { exact: true }).first()).toBeVisible();
  const failed = requests.at(-1)!;
  fail = false;
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByText(`Dizi ${failed[0].split(":")[1]}`, { exact: true }).first()).toBeVisible();
  expect(requests.at(-1)).toEqual(failed);
  await expect(page.getByText(/yayın bilgileri alınamadı/)).toHaveCount(0);
});

test("calendar does not claim all episodes were watched after a failure", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mozkantracker:v1", JSON.stringify({
      list: { "tv:1": { id: 1, type: "tv", title: "Dark", status: "watching" } },
      watched: {},
    }));
  });
  await page.route("**/api/progress?*", (route) => route.fulfill({ json: [] }));
  await page.goto("/takvim");
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
  await expect(page.getByText(/Hepsine yetiştin/)).toHaveCount(0);
});
