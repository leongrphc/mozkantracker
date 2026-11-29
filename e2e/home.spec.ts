import { expect, test } from "@playwright/test";

test("home page renders the app shell", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /mozkantracker/i }).first(),
  ).toBeVisible();
  await expect(page.getByRole("navigation")).toBeVisible();
});
