import { expect, test } from "./fixtures";

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

test("profil: izleme özeti, yıl resmi ve yapım sayfasına geçiş", async ({ page, tmdb }) => {
  void tmdb;
  await page.addInitScript(({ today, earlier }) => {
    const item = { poster: null, addedAt: 1, updatedAt: 1 };
    localStorage.setItem("mozkantracker:v1", JSON.stringify({
      version: 3,
      list: {
        "tv:2": { ...item, id: 2, type: "tv", title: "Dark", status: "watching", userRating: 9 },
        "movie:4": { ...item, id: 4, type: "movie", title: "Arrival", status: "done", watchedDate: earlier },
      },
      watched: { "tv:2": ["s1e1", "s1e2"] },
      watchEvents: [{ id: "a", itemKey: "tv:2", episodeKey: "s1e1", watchedDate: today, updatedAt: 1 }],
      progress: {},
      customLists: [],
    }));
  }, { today: day(0), earlier: day(3) });
  await page.goto("/");
  await page.getByRole("button", { name: "Daha" }).tap();
  await page.getByRole("button", { name: "Profilim" }).tap();

  await expect(page.getByRole("heading", { name: "Ana Profil" })).toBeVisible();
  await expect(page.getByText("2 bölüm", { exact: true })).toBeVisible();
  await expect(page.getByText(/Son bir yılda 2 gün izledin/)).toBeVisible();
  // Geniş görseli listede olmayan yapımın sahnesi TMDB'den tamamlanır.
  await expect(page.locator("main section img").first()).toHaveAttribute("src", /\/b2\.jpg$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Paylaşım resmi hazırla" }).tap();
  await expect(page.getByRole("img", { name: /izleme özeti resmi/ })).toHaveAttribute("src", /^data:image\/jpeg/);
  await page.getByRole("button", { name: "Kapat" }).tap();

  await page.locator("ol").getByRole("button", { name: /Dark/ }).tap();
  await expect(page.getByText("Dark özeti")).toBeVisible();
});

test("profil: boş listede ne yapılacağını söyler", async ({ page, tmdb }) => {
  void tmdb;
  await page.goto("/");
  await page.getByRole("button", { name: /^Profiller/ }).tap();
  await page.getByRole("menuitem", { name: "Profilim" }).tap();
  await expect(page.getByText("Listen henüz boş.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Dizi ve film keşfet" }).tap();
  await expect(page.getByRole("heading", { name: "Ana Profil" })).toBeHidden();
});
