import { beforeEach, describe, expect, it } from "vitest";
import { runSync } from "./sync-engine";
import type { SyncRecord } from "../../shared/sync-store";
import type { SyncedState } from "./tracker";

const item = (id: number, over = {}) => ({
  id, type: "tv" as const, title: `Dizi ${id}`, poster: null, status: "watching" as const, addedAt: 1, updatedAt: 1, ...over,
});
const json = (list: Record<string, unknown>) =>
  JSON.stringify({ version: 3, list, watched: {}, watchEvents: [], progress: {}, customLists: [] });

let server: { rev: number; data: string } | null;
let requests: string[];
let beforePut: (() => void) | null;

const fetchImpl = (async (_url: string, init: RequestInit) => {
  requests.push(init.method!);
  const rev = Number((init.headers as Record<string, string>)["x-sync-rev"]);
  if (init.method === "GET") {
    if (!server) return new Response("{}", { status: 404 });
    const headers = { "x-sync-rev": String(server.rev) };
    return server.rev === rev ? new Response(null, { status: 204, headers }) : new Response(server.data, { headers });
  }
  beforePut?.();
  beforePut = null;
  if ((server?.rev ?? 0) !== rev) return new Response("{}", { status: 409 });
  server = { rev: rev + 1, data: init.body as string };
  return Response.json({ rev: server.rev });
}) as unknown as typeof fetch;

function device(initial: string | null) {
  const records = new Map<string, SyncRecord>();
  const self = {
    local: initial,
    records,
    keys: () => Object.keys(JSON.parse(self.local!).list).sort(),
    sync: (pull = true) =>
      runSync({
        userId: "u", fetchImpl,
        store: {
          get: async (id) => records.get(id) ?? null,
          set: async (id, record) => void records.set(id, record),
          remove: async (id) => void records.delete(id),
        },
        readLocal: () => self.local,
        writeLocal: (state: SyncedState) => { self.local = JSON.stringify({ ...state, version: 3 }); return true; },
      }, { pull }),
  };
  return self;
}

beforeEach(() => { server = null; requests = []; beforePut = null; });

describe("runSync", () => {
  it("iki cihazı birleştirir ve silmeyi taşır", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    const pc = device(json({ "tv:2": item(2) }));
    await phone.sync();
    await pc.sync();
    await phone.sync();
    expect(phone.keys()).toEqual(["tv:1", "tv:2"]);

    phone.local = json({ "tv:2": item(2) });
    await phone.sync(false);
    await pc.sync();
    expect(pc.keys()).toEqual(["tv:2"]);
  });

  it("değişiklik yoksa ve çekme istenmediyse istek atmaz", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    await phone.sync();
    requests = [];
    await phone.sync(false);
    expect(requests).toEqual([]);
    await phone.sync(true);
    expect(requests).toEqual(["GET"]);
  });

  it("yazma sırasında başka cihaz araya girerse ikisini de korur", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    await phone.sync();
    phone.local = json({ "tv:1": item(1), "tv:3": item(3) });
    beforePut = () => { server = { rev: 2, data: json({ "tv:1": item(1), "tv:2": item(2) }) }; };
    await phone.sync(false);
    expect(phone.keys()).toEqual(["tv:1", "tv:2", "tv:3"]);
    expect(Object.keys(JSON.parse(server!.data).list).sort()).toEqual(["tv:1", "tv:2", "tv:3"]);
  });

  it("kaybolan yerel depoyu silme saymaz, buluttan geri getirir", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    await phone.sync();
    phone.local = null;
    await phone.sync();
    expect(phone.keys()).toEqual(["tv:1"]);
    expect(server!.rev).toBe(1);
  });

  it("sunucudaki kayıt kaybolduysa yereli silmez, yeniden yükler", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    await phone.sync();
    server = null;
    await phone.sync();
    expect(phone.keys()).toEqual(["tv:1"]);
    expect(Object.keys(JSON.parse(server!.data).list)).toEqual(["tv:1"]);
  });

  it("okunamayan bulut verisinde hiçbir tarafı ezmez", async () => {
    const phone = device(json({ "tv:1": item(1) }));
    server = { rev: 4, data: '{"bozuk":true}' };
    await expect(phone.sync()).rejects.toMatchObject({ code: "unreadable" });
    expect(phone.keys()).toEqual(["tv:1"]);
    expect(server.rev).toBe(4);
  });
});
