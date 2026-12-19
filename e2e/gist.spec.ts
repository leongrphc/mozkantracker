import { expect, test } from "@playwright/test";

const ID = "0123456789abcdef0123456789abcdef";
const show = { id: 1, type: "tv", title: "Dark", poster: null, status: "watching", addedAt: 1, updatedAt: 3 };
const movie = { id: 2, type: "movie", title: "Dune", poster: null, status: "plan", addedAt: 2, updatedAt: 4 };
const backup = {
  version: 3, watchEvents: [], progress: {}, customLists: [],
  list: { "movie:2": movie }, watched: {},
};

test("uploads the list to a gist and merges a backup fetched from it", async ({ page }) => {
  const uploads: { method: string; auth: string | undefined; body: string }[] = [];
  await page.route("https://api.github.com/gists**", async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      await route.fulfill({ json: { files: { "mozkantracker-backup.json": { content: JSON.stringify(backup) } } } });
      return;
    }
    uploads.push({ method: req.method(), auth: req.headers().authorization, body: req.postData() ?? "" });
    await route.fulfill({ json: { id: ID } });
  });
  await page.addInitScript((data) => {
    if (!localStorage.getItem("mozkantracker:v1")) localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
  }, { list: { "tv:1": show }, watched: { "tv:1": ["s1e1"] } });

  await page.goto("/listem");
  // Liste tarayıcıdan okununca sayfa hidrasyonu bitmiştir; daha önceki tıklama kaybolur.
  await expect(page.getByRole("button", { name: "Dark listeden çıkar" })).toBeVisible();
  await page.getByText("Bulut yedeği (GitHub Gist)").click();
  await page.getByLabel("GitHub token").fill("ghp_test");
  await page.getByRole("button", { name: "Buluta yükle" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Yedek buluta yüklendi." })).toBeVisible();
  await expect(page.getByLabel("Gist kimliği")).toHaveValue(ID);
  expect(uploads).toHaveLength(1);
  expect(uploads[0].method).toBe("POST");
  expect(uploads[0].auth).toBe("Bearer ghp_test");
  expect(JSON.parse(JSON.parse(uploads[0].body).files["mozkantracker-backup.json"].content).list["tv:1"].title).toBe("Dark");

  // Token yalnızca bu sekmede: localStorage'a yazılmadı.
  expect(await page.evaluate(() => localStorage.getItem("mozkantracker.gist_token"))).toBeNull();

  await page.getByRole("button", { name: "Buluttan getir" }).click();
  await expect(page.getByRole("heading", { name: "Yedek önizlemesi" })).toBeVisible();
  await page.getByRole("button", { name: "Listemle birleştir" }).click();
  await expect(page.getByRole("button", { name: "Dune listeden çıkar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dark listeden çıkar" })).toBeVisible();

  // İkinci yükleme aynı Gist'i günceller.
  await page.getByRole("button", { name: "Buluta yükle" }).click();
  await expect.poll(() => uploads.length).toBe(2);
  expect(uploads[1].method).toBe("PATCH");
});
