import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(fileURLToPath(new URL("../../public/sw.js", import.meta.url)), "utf8");
const ORIGIN = "https://watch.mozkan.com.tr";

type Listener = (event: { request?: Request; respondWith?: (r: Promise<Response>) => void; waitUntil: (p: Promise<unknown>) => void }) => void;

/** public/sw.js'i sahte bir service worker ortamında çalıştırır. */
function boot(fetchImpl: (req: Request) => Promise<Response>) {
  const stores = new Map<string, Map<string, Response>>();
  const keyOf = (r: Request | string) => (typeof r === "string" ? r : r.url);
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      match: async (r: Request | string) => m.get(keyOf(r))?.clone(),
      put: async (r: Request | string, res: Response) => void m.set(keyOf(r), res),
      addAll: async (urls: string[]) => {
        for (const u of urls) m.set(new URL(u, ORIGIN).href, new Response(`precached ${u}`));
      },
      keys: async () => [...m.keys()].map((k) => new Request(k)),
      delete: async (r: Request | string) => m.delete(keyOf(r)),
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (r: Request | string) => {
      for (const m of stores.values()) {
        const hit = m.get(new URL(keyOf(r), ORIGIN).href);
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };
  const listeners: Record<string, Listener> = {};
  const self = {
    location: new URL(ORIGIN),
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  new Function("self", "caches", "fetch", source)(self, caches, fetchImpl);

  const lifecycle = async (type: "install" | "activate") => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]({ waitUntil: (p) => (done = p) });
    await done;
  };
  /** undefined: SW isteğe karışmadı, tarayıcı kendisi getirir. */
  const request = async (url: string, init: RequestInit & { mode?: RequestMode } = {}) => {
    const { mode, ...rest } = init;
    const req = new Request(new URL(url, ORIGIN), rest);
    // "navigate" yalnızca tarayıcının kendi isteklerinde olur; elle verilemez.
    if (mode) Object.defineProperty(req, "mode", { value: mode });
    let responded: Promise<Response> | undefined;
    listeners.fetch({ request: req, respondWith: (r) => (responded = r), waitUntil: () => {} });
    return responded;
  };
  return { lifecycle, request, stores };
}

const html = (body: string) => {
  const res = new Response(body, { headers: { "content-type": "text/html" } });
  Object.defineProperty(res, "type", { value: "basic" });
  return res;
};

describe("service worker", () => {
  let online: boolean;
  let net: (req: Request) => Promise<Response>;
  beforeEach(() => {
    online = true;
    net = vi.fn(async (req: Request): Promise<Response> => {
      if (!online) throw new TypeError("Failed to fetch");
      return html(`fresh ${new URL(req.url).pathname}`);
    });
  });

  it("serves pages from the network and the last copy when offline", async () => {
    const sw = boot(net);
    await sw.lifecycle("install");
    expect(await (await sw.request("/listem", { mode: "navigate" }))!.text()).toBe("fresh /listem");

    online = false;
    // Sorgu dizesi farklı olsa da aynı sayfa.
    expect(await (await sw.request("/listem?sekme=izliyorum", { mode: "navigate" }))!.text()).toBe("fresh /listem");
  });

  it("falls back to home, then to the offline page", async () => {
    const sw = boot(net);
    await sw.lifecycle("install");
    online = false;
    expect(await (await sw.request("/takvim", { mode: "navigate" }))!.text()).toBe("precached /offline.html");
    online = true;
    await sw.request("/", { mode: "navigate" });
    online = false;
    expect(await (await sw.request("/takvim", { mode: "navigate" }))!.text()).toBe("fresh /");
  });

  it("caches hashed static files and leaves API, POST and other sites alone", async () => {
    const sw = boot(net);
    await (await sw.request("/_next/static/chunks/app.js"))!.text();
    online = false;
    expect(await (await sw.request("/_next/static/chunks/app.js"))!.text()).toBe("fresh /_next/static/chunks/app.js");

    expect(await sw.request("/api/tmdb?path=/trending/all/week")).toBeUndefined();
    expect(await sw.request("/api/progress", { method: "POST", body: "{}" })).toBeUndefined();
    expect(await sw.request("https://image.tmdb.org/t/p/w342/x.jpg")).toBeUndefined();
  });

  it("drops caches from older versions on activate", async () => {
    const sw = boot(net);
    sw.stores.set("mozkan-pages-v0", new Map());
    sw.stores.set("someone-else", new Map());
    await sw.lifecycle("install");
    await sw.lifecycle("activate");
    expect([...sw.stores.keys()].sort()).toEqual(["mozkan-shell-v1", "someone-else"]);
  });
});
