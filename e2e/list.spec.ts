import { expect, test } from "@playwright/test";

const show = {
  id: 1, type: "tv", title: "Dark", poster: null, status: "watching",
  addedAt: 1, updatedAt: 3,
};
const initial = { list: { "tv:1": show }, watched: { "tv:1": ["s1e1"] } };

test("validates, previews, merges and undoes a backup", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
  }, initial);
  await page.goto("/listem");
  const file = page.locator('input[type="file"]');
  const upload = (data: unknown) => file.setInputFiles({
    name: "backup.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  const snapshot = () => page.evaluate(() => JSON.parse(localStorage.getItem("mozkantracker:v1")!));
  await expect(page.getByLabel("Dark durumu")).toBeVisible();
  await upload({ foo: 1 });
  await expect(page.getByText(/Geçerli bir yedek/)).toBeVisible();
  expect(await snapshot()).toEqual(initial);
  await upload({ list: {}, watched: { "1": ["s1e2"] } });
  await expect(page.getByText("Yedek önizlemesi")).toBeVisible();
  expect(await snapshot()).toEqual(initial);
  await page.getByRole("button", { name: "Listemle birleştir" }).click();
  expect((await snapshot()).watched["tv:1"]).toEqual(["s1e1", "s1e2"]);
  await page.getByRole("button", { name: "İçe aktarmayı geri al" }).click();
  expect(await snapshot()).toEqual(initial);
});
