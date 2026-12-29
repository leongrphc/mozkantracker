import { test as base, type CDPSession, type Page } from "@playwright/test";

type Raw = Record<string, unknown>;

const movie = (id: number, title: string): Raw => ({
  id,
  media_type: "movie",
  title,
  release_date: "2021-10-22",
  poster_path: `/p${id}.jpg`,
  backdrop_path: `/b${id}.jpg`,
  vote_average: 7.8,
  overview: `${title} özeti`,
});

const show = (id: number, name: string): Raw => ({
  id,
  media_type: "tv",
  name,
  first_air_date: "2017-12-01",
  poster_path: `/p${id}.jpg`,
  backdrop_path: `/b${id}.jpg`,
  vote_average: 8.4,
  overview: `${name} özeti`,
});

const series = (id: number, name: string): Raw => ({
  ...show(id, name),
  genres: [],
  credits: { cast: [], crew: [] },
  seasons: [{ id: 21, season_number: 1, name: "Sezon 1", episode_count: 2 }],
});

/** Biri kısa, biri satıra sığmayan adlı iki bölüm. */
const SEASON: Raw = {
  episodes: [
    { id: 211, season_number: 1, episode_number: 1, name: "Kaç", air_date: "2022-02-18", runtime: 53, overview: "Kısa özet" },
    {
      id: 212,
      season_number: 1,
      episode_number: 2,
      name: "Sıcak Gün Işığı ve Dondurucu Karanlıkta Geçen Upuzun Bir Bölüm Adı",
      air_date: "2022-02-25",
      runtime: 58,
      overview: "Satıra sığmayacak kadar uzun bir bölüm özeti burada devam ediyor ve ediyor",
    },
  ],
};

/** Yol başına sabit TMDB yanıtları; canlı proxy'ye hiç gidilmez. */
const RESPONSES: Record<string, Raw> = {
  "/trending/all/week": { results: [movie(1, "Dune"), show(2, "Dark"), movie(5, "Her")] },
  "/discover/tv": { page: 1, total_pages: 1, results: [show(3, "Severance"), show(6, "Mr. Robot")] },
  "/discover/movie": { page: 1, total_pages: 1, results: [movie(4, "Arrival"), movie(7, "Heat")] },
  "/movie/4": { ...movie(4, "Arrival"), genres: [], runtime: 116, credits: { cast: [], crew: [] } },
  "/tv/2": series(2, "Dark"),
  "/tv/2/season/1": SEASON,
  "/tv/3": series(3, "Severance"),
  "/tv/3/season/1": SEASON,
};

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

export interface TmdbLog {
  /** Gelen istek yolları, sırayla. */
  paths: string[];
}

export const test = base.extend<{ tmdb: TmdbLog }>({
  tmdb: async ({ page }, provide) => {
    const log: TmdbLog = { paths: [] };
    await page.addInitScript(() => {
      localStorage.setItem("mozkantracker.desktop.onboarded", "1");
    });
    await page.route("**/api/tmdb?**", async (route) => {
      const path = new URL(route.request().url()).searchParams.get("path") ?? "";
      log.paths.push(path);
      await route.fulfill({ json: RESPONSES[path] ?? { page: 1, total_pages: 1, results: [] } });
    });
    await page.route("https://image.tmdb.org/**", (route) =>
      route.fulfill({ body: PIXEL, contentType: "image/png" }),
    );
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    await provide(log);
  },
});

export { expect } from "@playwright/test";

/** Gerçek parmak hareketleri: Chromium'un dokunma girdisi (CDP). */
export async function touch(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}

export async function longPress(page: Page, x: number, y: number, ms = 700) {
  const cdp = await touch(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(ms);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8) {
  const cdp = await touch(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
