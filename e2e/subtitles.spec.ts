import { expect, test, type Page } from "@playwright/test";

test.use({ actionTimeout: 6_000 });

/** Konumunu bildiren sahte kaynak; gerçek sitelere istek gitmez. */
const FAKE_PLAYER = `<!doctype html><body style="margin:0;background:#234;height:100vh">
<button id="fs" style="position:absolute;right:0;bottom:0">Tam ekran</button><script>
let time = 0, playing = false, last = performance.now();
const send = (type, extra = {}) => parent.postMessage({ type: "cinesrc:" + type, currentTime: time, duration: 5400, ...extra }, "*");
addEventListener("message", (e) => {
  const { command, args = [] } = e.data || {};
  if (command === "seek") { time = args[0]; send("seeked"); }
  if (command === "play") { playing = true; send("play"); }
  if (command === "pause") { playing = false; send("pause"); }
});
setInterval(() => { const now = performance.now(); if (playing) { time += (now - last) / 1000; send("timeupdate"); } last = now; }, 250);
fs.onclick = () => document.documentElement.requestFullscreen();
send("ready");
</script>`;

const stamp = (sec: number) => new Date(sec * 1000).toISOString().slice(11, 23);
const VTT = `WEBVTT\n\n${Array.from({ length: 600 }, (_, i) => `${stamp(i * 5)} --> ${stamp(i * 5 + 5)}\nReplik ${i}`).join("\n\n")}\n`;

async function open(page: Page) {
  await page.route(/https:\/\/(cinesrc\.st|vidsrc\.pm|vidsrc\.party)\//, (route) =>
    route.fulfill({ contentType: "text/html", body: route.request().url().includes("cinesrc") ? FAKE_PLAYER : "<body>" }));
  await page.route("**/api/sources/health", (route) => route.fulfill({ json: { sources: {} } }));
  await page.route("**/api/player-event", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/subtitle?*", (route) => {
    const url = new URL(route.request().url());
    return url.searchParams.has("mode")
      ? route.fulfill({ json: ["a", "b"].map((id) => ({ label: `Sürüm ${id}`, vttUrl: `${url.origin}/api/subtitle?file=${id}` })) })
      : route.fulfill({ contentType: "text/vtt", body: VTT });
  });
  await page.goto("/izle/movie/603");
  await expect(page.locator("iframe, a[href*='themoviedb.org/settings']").first()).toBeVisible();
  test.skip(!(await page.locator("iframe").count()), "TMDB anahtarı tanımlı değil");
}

const command = (page: Page, name: string, ...args: unknown[]) =>
  page.locator("iframe").evaluate((el, message) => (el as HTMLIFrameElement).contentWindow!.postMessage(message, "*"),
    { type: "cinesrc:command", command: name, args });
const enable = (page: Page) => page.getByRole("button", { name: "Altyazı ekle" }).click();
const text = (page: Page) => page.getByTestId("subtitle-text");

test("subtitles follow the video, sync to a tapped line and survive a reload", async ({ page }) => {
  await open(page);
  await command(page, "play");
  await command(page, "seek", 101);
  await enable(page);
  await expect(text(page)).toHaveText("Replik 20");
  await command(page, "seek", 1001);
  await expect(text(page)).toHaveText("Replik 200");
  await command(page, "pause");

  // Video 1001. saniyede ama duyulan replik 198. satır (990): altyazı ~10,75 sn gecikmeli gelmeli.
  await page.getByRole("button", { name: /Replik 198$/ }).click();
  await expect(text(page)).toHaveText("Replik 198");
  await expect(page.getByTestId("subtitle-offset")).toHaveText(/^\+1[01](,\d+)? sn$/);
  await page.getByRole("button", { name: "Geç geliyor" }).click();
  await expect(page.getByTestId("subtitle-offset")).toHaveText(/^\+10(,\d+)? sn$/);
  const offset = await page.getByTestId("subtitle-offset").innerText();

  await page.reload();
  await page.getByRole("button", { name: "Altyazı: Türkçe" }).click();
  await expect(page.getByTestId("subtitle-offset")).toHaveText(offset);
  // Kaldığı yerden devam: kayıt 1001, 5 saniye geriden başlar.
  await command(page, "play");
  await expect(text(page)).toHaveText(/Replik 19[678]/);
});

test("subtitles stay visible in the source's fullscreen and adjustable in ours", async ({ page }) => {
  await open(page);
  await enable(page);
  await command(page, "seek", 101);
  await command(page, "play");
  await expect(text(page)).toHaveText("Replik 20");
  await page.frameLocator("iframe").getByRole("button", { name: "Tam ekran" }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe("IFRAME");
  await expect(page.locator("[popover]:popover-open").getByTestId("subtitle-text")).toBeVisible();
  // Ekranın ortasındaki tıklama oynatıcıya gitmeli, altyazı katmanına değil.
  expect(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName)).toBe("IFRAME");
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.locator("[popover]")).toHaveCount(0);
  await expect(text(page)).toBeVisible();

  await page.getByRole("button", { name: "Altyazı panelini gizle" }).click();
  await page.getByRole("button", { name: "Tam ekran", exact: true }).click();
  await page.getByRole("button", { name: "Altyazı ayarı" }).click();
  await page.getByRole("button", { name: "Erken geliyor" }).click();
  await expect(page.getByTestId("subtitle-offset")).toHaveText("+0,5 sn");
  await expect(text(page)).toBeVisible();
  await page.getByRole("button", { name: "Altyazı panelini gizle" }).click();
  await expect(page.getByTestId("subtitle-offset")).toHaveCount(0);
});

test("a source without time reports runs on a tapped line", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "VidSrc PM" }).click();
  await enable(page);
  await expect(page.getByText(/Videoyu başlat/)).toBeVisible();
  await expect(text(page)).toHaveCount(0);
  await page.getByPlaceholder("Replik ara…").fill("Replik 300");
  await page.getByRole("button", { name: /Replik 300$/ }).click();
  await expect(text(page)).toHaveText("Replik 300");
  await expect(text(page)).toHaveText("Replik 301", { timeout: 8_000 });
  await page.getByRole("button", { name: "Altyazıyı durdur" }).click();
  await page.waitForTimeout(5_500);
  await expect(text(page)).toHaveText("Replik 301");
});

test("a local file replaces the found subtitles without reloading the video", async ({ page }) => {
  await open(page);
  let loads = 0;
  page.on("request", (r) => { if (r.url().startsWith("https://cinesrc.st")) loads += 1; });
  await enable(page);
  await command(page, "seek", 2);
  await command(page, "play");
  await expect(text(page)).toHaveText("Replik 0");
  const input = page.getByLabel("Altyazı dosyası yükle");
  await input.setInputFiles({ name: "bos.srt", mimeType: "text/plain", buffer: Buffer.from("merhaba") });
  await expect(page.locator("section").getByRole("alert")).toContainText("altyazı bulunamadı");
  const srt = Buffer.concat([Buffer.from("1\r\n00:00:00,000 --> 00:01:00,000\r\nG"), Buffer.from([0xfc]), Buffer.from("nayd"), Buffer.from([0xfd]), Buffer.from("n\r\n")]);
  await input.setInputFiles({ name: "film.srt", mimeType: "text/plain", buffer: srt });
  await expect(text(page)).toHaveText("Günaydın");
  await page.getByRole("button", { name: "Altyazıyı kapat" }).click();
  await expect(text(page)).toHaveCount(0);
  expect(loads).toBe(0);
});

for (const design of ["cinema", "classic"]) {
  test(`the subtitle panel opens under the video on a phone in ${design}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.addInitScript((value) => localStorage.setItem("mozkantracker.design", value), design);
    await open(page);
    await enable(page);
    const panel = page.getByRole("region", { name: "Altyazı" });
    await expect(panel.getByRole("button", { name: /Replik 0$/ })).toBeVisible();
    const [video, box] = await Promise.all([page.locator("iframe").boundingBox(), panel.boundingBox()]);
    expect(box!.y).toBeGreaterThanOrEqual(video!.y + video!.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Altyazı: Türkçe" }).click();
    await expect(panel).toHaveCount(0);
  });
}

test("without a fullscreen API the video fills the phone, sideways when held upright", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false }));
  await open(page);
  await enable(page);
  await command(page, "seek", 101);
  await command(page, "play");
  await expect(text(page)).toHaveText("Replik 20");
  let loads = 0;
  page.on("request", (r) => { if (r.url().startsWith("https://cinesrc.st")) loads += 1; });

  await page.getByRole("button", { name: "Tam ekran", exact: true }).click();
  const fills = async (width: number, height: number) => {
    await expect.poll(() => page.locator("iframe").boundingBox()).toEqual({ x: 0, y: 0, width, height });
    // Üstte site menüsü kalmamalı; köşeler ve orta videoya ait.
    expect(await page.evaluate(() => [[5, 5], [innerWidth / 2, innerHeight / 2], [innerWidth - 5, innerHeight - 5]]
      .map(([x, y]) => document.elementFromPoint(x, y)?.tagName))).toEqual(["IFRAME", "IFRAME", "IFRAME"]);
  };
  await fills(390, 844);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dik.png` });
  await page.setViewportSize({ width: 844, height: 390 });
  await fills(844, 390);
  await expect(text(page)).toBeVisible();
  await page.getByRole("button", { name: "Altyazı ayarı" }).click();
  await page.getByRole("button", { name: "Erken geliyor" }).click();
  await expect(page.getByTestId("subtitle-offset")).toHaveText("+0,5 sn");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/yan.png` });
  await page.getByRole("button", { name: "Altyazıyı kapat" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Tam ekrandan çık" }).click();
  await expect.poll(async () => (await page.locator("iframe").boundingBox())!.height).toBeLessThan(300);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  expect(loads).toBe(0);
});
