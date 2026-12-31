import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const SEGMENT = readFileSync("desktop/src-tauri/tests/speech/tone.ts");
const PROXY = "http://127.0.0.1:9";

const cue = (i: number) => {
  const at = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(3).padStart(6, "0")}`;
  return `${at(i * 4)} --> ${at(i * 4 + 3)}\nReplik ${i}\n`;
};
const SUBTITLE = `WEBVTT\n\n${Array.from({ length: 60 }, (_, i) => cue(i)).join("\n")}`;

/** Yerel motorun yerine geçen kısa bir HLS akışı; altyazı kaynağın kendisinden gelir. */
test.beforeEach(async ({ page, tmdb }) => {
  void tmdb;
  await page.addInitScript((proxy) => {
    const item = { title: "Arrival", url: "x", poster: "", mediaType: "movie", providerId: "p", providerName: "Test", episodes: [], alternateMatches: [] };
    const source = {
      label: "Kaynak",
      streamUrl: `${proxy}/proxy?k=1&u=film.m3u8`,
      referer: "",
      quality: "",
      isHls: true,
      subtitles: [{ file: `${proxy}/sub?k=1`, label: "Türkçe", language: "tr", default: true }],
    };
    const replies: Record<string, unknown> = { search_media: [item], extract_movie_stream: { ...source, sources: [source] } };
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => 0,
        invoke: (name: string, args?: { path?: string }) => name === "tmdb_request"
          ? fetch(`https://watch.mozkan.com.tr/api/tmdb?path=${encodeURIComponent(args?.path ?? "")}`).then((r) => r.json())
          : Promise.resolve(name in replies ? replies[name] : /list|popular|get_providers|disabled/.test(name) ? [] : null),
      },
    });
  }, PROXY);
  const cors = { "access-control-allow-origin": "*" };
  await page.route(`${PROXY}/**`, (route) => {
    const url = route.request().url();
    if (url.includes("/speech")) return route.fulfill({ status: 204, headers: cors });
    if (url.includes("/sub")) return route.fulfill({ body: SUBTITLE, headers: cors, contentType: "text/vtt" });
    if (url.includes("m3u8")) {
      return route.fulfill({
        body: "#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:2.5,\nseg.ts\n#EXT-X-ENDLIST\n",
        headers: cors,
        contentType: "application/vnd.apple.mpegurl",
      });
    }
    return route.fulfill({ body: SEGMENT, headers: cors, contentType: "video/mp2t" });
  });
  await page.goto("/");
  await page.locator("[data-card]").filter({ hasText: "Arrival" }).first().locator("button").first().tap();
  await page.getByRole("button", { name: /Oynat|İzle/ }).first().tap();
  await expect(page.locator("video")).toBeVisible();
});

test("tapping a line syncs the subtitle on the phone, and it can go back to automatic", async ({ page }) => {
  const open = page.getByRole("button", { name: "Eşitle", exact: true });
  await expect(open).toBeVisible();
  await open.tap();
  const panel = page.getByRole("region", { name: "Altyazı eşitleme" });
  await expect(panel.getByRole("status")).toContainText("Film dinleniyor");

  // Panel ekrana sığar, denetim çubuğunun üstünde kalır.
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  // Arama kutusundaki harfler oynatıcı kısayolu sayılmaz.
  await panel.getByRole("searchbox").fill("");
  await panel.getByRole("searchbox").pressSequentially("replik 25");
  await expect(panel.getByTestId("sync-offset")).toHaveText("0 sn");
  await panel.getByRole("button", { name: "Replik 25" }).tap();
  await expect(panel.getByRole("status")).toHaveText("Elle ayarlandı");
  await expect(panel.getByTestId("sync-offset")).toHaveText(/^-(100|9[789])/);

  await panel.getByRole("button", { name: "Otomatiğe dön" }).tap();
  await expect(panel.getByTestId("sync-offset")).toHaveText("0 sn");
  await panel.getByRole("button", { name: "Erken geliyor" }).tap();
  await expect(panel.getByTestId("sync-offset")).toHaveText("+0,25 sn");

  await panel.getByRole("button", { name: "Eşitleme panelini kapat" }).tap();
  await expect(panel).toHaveCount(0);
});
