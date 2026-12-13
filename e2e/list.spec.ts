import { expect, test } from "@playwright/test";

const show = {
  id: 1, type: "tv", title: "Dark", poster: null, status: "watching",
  addedAt: 1, updatedAt: 3,
};
const initial = { list: { "tv:1": show }, watched: { "tv:1": ["s1e1"] } };

test("searches shows across TVmaze and TMDB with Turkish or ASCII letters", async ({ page }) => {
  await page.addInitScript((item) => {
    localStorage.setItem("mozkantracker:v1", JSON.stringify({
      list: {
        "tv:1": item,
        "tvm:2": { ...item, type: "tvm", id: 2, title: "Şahsiyet" },
        "movie:3": { ...item, type: "movie", id: 3, title: "Film" },
      },
      watched: {},
    }));
  }, show);
  await page.goto("/listem");
  await expect(page.getByLabel("Film durumu")).toBeVisible();
  await page.getByLabel("Türe göre filtrele").selectOption("tv");
  await expect(page.getByLabel("Film durumu")).toHaveCount(0);
  await expect(page.getByLabel("Dark durumu")).toBeVisible();
  await page.getByRole("searchbox", { name: "Listemde ara" }).fill("SAHSIYET");
  await expect(page.getByLabel("Şahsiyet durumu")).toBeVisible();
  await expect(page.getByLabel("Dark durumu")).toHaveCount(0);
});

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
  expect(await snapshot()).toMatchObject(initial);
});
