import { expect, test } from "@playwright/test";

const show = {
  id: 1, type: "tv", title: "Dark", poster: null, status: "watching",
  addedAt: 1, updatedAt: 3,
};
const initial = { list: { "tv:1": show }, watched: { "tv:1": ["s1e1"] } };

test("protects reviews on removal and updates the list in another tab", async ({ page, context }) => {
  await page.goto("/listem");
  await page.evaluate((data) => {
    localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
  }, { ...initial, list: { "tv:1": { ...show, note: "Tekrar izle" } } });
  await page.reload();
  const remove = page.getByRole("button", { name: "Dark listeden çıkar" });
  await expect(remove).toBeVisible();
  const second = await context.newPage();
  await second.goto("/listem");
  const favorite = second.getByRole("button", { name: "Dark favori" });
  await favorite.click();
  await expect(page.getByRole("button", { name: "Dark favori" })).toHaveAttribute("aria-pressed", "true");
  let message = "";
  page.once("dialog", (dialog) => {
    message = dialog.message();
    return dialog.dismiss();
  });
  await remove.click();
  expect(message).toContain("puan, not ve izleme tarihi");
  expect(message).toContain("diğer listelerden");
  await page.getByRole("button", { name: "Dark için puan ve not" }).click();
  await expect(page.getByLabel("Kişisel notum")).toHaveValue("Tekrar izle");
  await page.keyboard.press("Escape");
  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(favorite).toHaveCount(0);
});

test("saves a review, reloads it and clears it without changing watch status", async ({ page }) => {
  await page.addInitScript((data) => {
    if (!localStorage.getItem("mozkantracker:v1")) localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
  }, initial);
  await page.goto("/listem");
  const button = page.getByRole("button", { name: "Dark için puan ve not" });
  const dialog = page.getByRole("dialog", { name: "Puan ve not" });
  await button.click();
  await dialog.getByRole("button", { name: "9", exact: true }).click();
  await dialog.getByLabel("İzleme tarihi").fill("2024-05-09");
  await dialog.getByLabel("Kişisel notum").fill("  Yeniden izle  ");
  await dialog.getByText("Kaydet").click();
  await expect(button).toContainText("9/10");
  await page.reload();
  await button.click();
  await expect(dialog.getByLabel("İzleme tarihi")).toHaveValue("2024-05-09");
  await expect(dialog.getByLabel("Kişisel notum")).toHaveValue("Yeniden izle");
  await dialog.getByText("Puanı kaldır").click();
  await dialog.getByLabel("İzleme tarihi").fill("");
  await dialog.getByLabel("Kişisel notum").fill("");
  await dialog.getByText("Kaydet").click();
  await expect(page.getByLabel("Dark durumu")).toHaveValue("watching");
  const item = await page.evaluate(() => JSON.parse(localStorage.getItem("mozkantracker:v1")!).list["tv:1"]);
  expect(item.note).toBeUndefined();
  expect(item.userRating).toBeUndefined();
  expect(item.watchedDate).toBeUndefined();
});

test("favorites and custom lists survive reload, rename and safe removal", async ({ page }) => {
  await page.addInitScript((data) => {
    if (!localStorage.getItem("mozkantracker:v1")) localStorage.setItem("mozkantracker:v1", JSON.stringify(data));
  }, initial);
  await page.goto("/listem");
  const favorite = page.getByRole("button", { name: "Dark favori" });
  await favorite.click();
  await page.getByRole("button", { name: "Dark için liste seç" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Favorilerim")).toBeChecked();
  await dialog.getByLabel("Yeni liste").fill("Hafta sonu");
  await dialog.getByText("Oluştur ve ekle").click();
  await expect(dialog.getByLabel("Hafta sonu")).toBeChecked();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  const filter = page.getByLabel("Liste seç", { exact: true });
  await filter.selectOption({ label: "Favorilerim" });
  await page.getByRole("button", { name: "Dark sadece bu listeden çıkar" }).click();
  await expect(favorite).toHaveCount(0);
  await filter.selectOption({ label: "Hafta sonu" });
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await page.getByText("Listeleri yönet").click();
  await dialog.getByText("Adı değiştir").click();
  await dialog.getByLabel("Liste adı").fill("Favorilerim");
  await dialog.getByText("Kaydet").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Liste adı").fill("Yeni isim");
  await dialog.getByText("Kaydet").click();
  await expect(dialog.getByText("Yeni isim")).toBeVisible();
  page.once("dialog", (confirm) => confirm.accept());
  await dialog.getByText("Sil", { exact: true }).click();
  await expect(dialog.getByText("Yeni isim")).toHaveCount(0);
  await dialog.getByLabel("Kapat").click();
  await expect(page.getByLabel("Dark durumu")).toHaveValue("watching");
  await expect(filter).toHaveValue("");
});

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
