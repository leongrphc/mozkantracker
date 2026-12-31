import { expect, test } from "./fixtures";

// Sitenin yerine geçen küçük bir sunucu: kod ikinci sorguda onaylanır.
test("hesapla giriş: kod görünür, onaydan sonra listeler birleşir, çıkınca liste kalır", async ({ page, tmdb }) => {
  void tmdb;
  await page.addInitScript(() => {
    const item = (id: number, title: string) => ({ id, type: "movie", title, poster: null, status: "plan", addedAt: 1, updatedAt: 1 });
    if (!localStorage.getItem("mozkantracker:v1")) {
      localStorage.setItem("mozkantracker:v1", JSON.stringify({ list: { "movie:4": item(4, "Arrival") }, watched: {} }));
    }
    let polls = 0;
    let cloud = { rev: 1, data: JSON.stringify({ version: 3, list: { "movie:7": item(7, "Heat") }, watched: {}, watchEvents: [], progress: {}, customLists: [] }) };
    const reply = (status: number, body: unknown, rev: number | null = null) =>
      ({ status, rev: rev === null ? null : String(rev), body: typeof body === "string" ? body : JSON.stringify(body) });
    const account = ({ method, path, body }: { method: string; path: string; body?: string }) => {
      if (path.endsWith("/device/code")) {
        return reply(200, { device_code: "d", user_code: "ABCDEFGH", verification_uri_complete: "https://watch.mozkan.com.tr/hesap?user_code=ABCDEFGH", expires_in: 600, interval: 1 });
      }
      if (path.endsWith("/device/token")) return ++polls < 2 ? reply(400, { error: "authorization_pending" }) : reply(200, { access_token: "t" });
      if (path === "/api/account") return reply(200, { user: { id: "u", name: "Deneme", email: "deneme@example.test" } });
      if (path === "/api/sync" && method === "GET") return reply(200, cloud.data, cloud.rev);
      if (path === "/api/sync") {
        cloud = { rev: cloud.rev + 1, data: body! };
        return reply(200, { rev: cloud.rev });
      }
      return reply(200, {});
    };
    window.open = () => null;
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => 0,
        invoke: (name: string, args?: { path?: string; request?: { method: string; path: string; body?: string } }) =>
          name === "tmdb_request"
            ? fetch(`https://watch.mozkan.com.tr/api/tmdb?path=${encodeURIComponent(args?.path ?? "")}`).then((r) => r.json())
            : name === "account_request" ? Promise.resolve(account(args!.request!))
              : Promise.resolve(/list|popular|get_providers|disabled/.test(name) ? [] : null),
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^Profiller/ }).tap();
  await page.getByRole("menuitem", { name: "Hesapla giriş yap" }).tap();
  await page.getByRole("button", { name: "Giriş yap", exact: true }).tap();
  await expect(page.getByLabel("Giriş kodu")).toHaveText("ABCD-EFGH");
  await expect(page.getByText("deneme@example.test")).toBeVisible();
  await expect(page.getByText(/^Son eşitleme:/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Buluta Yedekle" })).toBeDisabled();
  const titles = () => page.evaluate(() =>
    Object.values(JSON.parse(localStorage.getItem("mozkantracker:v1")!).list as Record<string, { title: string }>).map((i) => i.title).sort());
  expect(await titles()).toEqual(["Arrival", "Heat"]);

  await page.getByRole("button", { name: "Çıkış yap" }).tap();
  await expect(page.getByText("Çıkış yapıldı. Listen bu cihazda duruyor.")).toBeVisible();
  expect(await titles()).toEqual(["Arrival", "Heat"]);
  expect(await page.evaluate(() => localStorage.getItem("mozkantracker.desktop.account"))).toBeNull();
});
