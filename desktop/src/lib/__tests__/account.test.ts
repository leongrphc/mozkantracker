import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncRecord } from "../../../../shared/sync-store";

const records = new Map<string, SyncRecord>();
const secrets = new Map<string, string>();
const invoke = vi.fn();
let keychain = true;

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("../open-external", () => ({ openExternal: vi.fn() }));
vi.mock("../secret-store", () => ({
  getSecret: async (k: string) => secrets.get(k) ?? null,
  setSecret: async (k: string, v: string) => keychain && Boolean(secrets.set(k, v)),
  deleteSecret: async (k: string) => secrets.delete(k),
}));
vi.mock("../../../../shared/sync-store", () => ({
  idbStore: {
    get: async (k: string) => records.get(k) ?? null,
    set: async (k: string, r: SyncRecord) => void records.set(k, r),
    remove: async (k: string) => void records.delete(k),
  },
  firstBackup: { get: async () => null, set: async () => {}, remove: async () => {} },
}));

import { belongsToAnother, connect, disconnect, forgetProfile, login, refreshAccount, resetAccountForTests, syncNow } from "../account";
import { addProfile, switchProfile } from "../profiles";
import { getTrackerSnapshot, removeTrackedItem, resetTrackerCache, setItemStatus } from "../tracker";

const user = { id: "u1", name: "A", email: "a@example.test" };
const other = { id: "u2", name: "B", email: "b@example.test" };
const session = { token: "gizli", user };
const film = (id: number, title: string) => ({ id, type: "movie" as const, title, poster: null });
const titles = () => Object.values(getTrackerSnapshot().list).map((i) => i.title).sort();
const cloud = () => Object.values(JSON.parse(server!.data).list as Record<string, { title: string }>).map((i) => i.title).sort();

let server: { rev: number; data: string } | null;
let status: number | null;
let onRequest: (() => void) | null;

beforeEach(() => {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  records.clear();
  secrets.clear();
  keychain = true;
  server = null;
  status = null;
  onRequest = null;
  switchProfile("default");
  resetTrackerCache();
  resetAccountForTests();
  invoke.mockReset();
  invoke.mockImplementation(async (_: string, { request: r }: { request: { method: string; path: string; token?: string; rev?: number; body?: string } }) => {
    onRequest?.();
    if (r.path !== "/api/sync") return { status: 200, rev: null, body: "{}" };
    if (status) return { status, rev: null, body: status === 403 ? "<html>engellendi</html>" : '{"error":"x"}' };
    if (r.token !== "gizli") return { status: 401, rev: null, body: "{}" };
    if (r.method === "GET") {
      if (!server) return { status: 404, rev: null, body: "{}" };
      return server.rev === r.rev
        ? { status: 204, rev: String(server.rev), body: "" }
        : { status: 200, rev: String(server.rev), body: server.data };
    }
    if ((server?.rev ?? 0) !== r.rev) return { status: 409, rev: null, body: "{}" };
    server = { rev: r.rev! + 1, data: r.body! };
    return { status: 200, rev: null, body: JSON.stringify({ rev: server.rev }) };
  });
});
afterEach(() => vi.unstubAllGlobals());

const webList = (extra: Record<string, unknown> = {}) => JSON.stringify({
  version: 3, watched: { "tvm:7": ["s1e1"] }, watchEvents: [], progress: {}, customLists: [],
  list: {
    "movie:1": { ...film(1, "Webden"), status: "plan", addedAt: 1, updatedAt: 1 },
    "tvm:7": { id: 7, type: "tvm", title: "Web dizisi", poster: null, status: "watching", addedAt: 1, updatedAt: 1 },
    ...extra,
  },
});

describe("hesap eşitlemesi", () => {
  it("iki listeyi birleştirir, web'e özgü kayıtları korur ve boşuna yazmaz", async () => {
    server = { rev: 1, data: webList() };
    setItemStatus(film(2, "Uygulamadan"), "done");
    expect(await connect(session)).toBe(true);
    expect(titles()).toEqual(["Uygulamadan", "Webden"]);
    expect(cloud()).toEqual(["Uygulamadan", "Web dizisi", "Webden"]);
    expect(getTrackerSnapshot().watched["tvm:7"]).toEqual(["s1e1"]);
    const { rev } = server!;
    await syncNow(true);
    await syncNow(true);
    expect(server!.rev).toBe(rev);
  });

  it("silmeyi taşır", async () => {
    server = { rev: 1, data: webList() };
    await connect(session);
    removeTrackedItem("movie", 1);
    await syncNow(false);
    expect(cloud()).toEqual(["Web dizisi"]);
  });

  it("yalnızca bağlı profil eşitlenir; istek sürerken profil değişirse iki liste de korunur", async () => {
    setItemStatus(film(2, "Ana"), "plan");
    await connect(session);
    const second = addProfile("Çocuk");
    resetTrackerCache();
    setItemStatus(film(3, "Çocuğun"), "plan");
    expect(await syncNow(true)).toBe(false);
    expect(cloud()).toEqual(["Ana"]);

    switchProfile("default");
    resetTrackerCache();
    server = { rev: 9, data: webList() };
    onRequest = () => { switchProfile(second.id); resetTrackerCache(); };
    expect(await syncNow(true)).toBe(false);
    expect(titles()).toEqual(["Çocuğun"]);
    onRequest = null;
    switchProfile("default");
    resetTrackerCache();
    expect(titles()).toEqual(["Ana"]);
  });

  it("başka hesabın listesini fark eder; yalnızca hesaptakini seçince eskisi hesaba karışmaz", async () => {
    setItemStatus(film(2, "Eski"), "plan");
    await connect(session);
    await disconnect();
    expect(titles()).toEqual(["Eski"]);
    expect(secrets.size).toBe(0);
    expect(belongsToAnother(user)).toBe(false);
    expect(belongsToAnother(other)).toBe(true);
    server = { rev: 1, data: webList() };
    await connect({ token: "gizli", user: other }, "discard-local");
    expect(titles()).toEqual(["Webden"]);
    expect(cloud()).not.toContain("Eski");
  });

  it("güvenlik duvarının 403 sayfası oturumu kapatmaz, 401 kapatır; liste durur", async () => {
    setItemStatus(film(2, "Ana"), "plan");
    await connect(session);
    status = 403;
    await syncNow(true);
    expect(secrets.size).toBe(1);
    status = 401;
    await syncNow(true);
    expect(secrets.size).toBe(0);
    expect(titles()).toEqual(["Ana"]);
  });

  it("anahtar zinciri varsa anahtar local storage'a yazılmaz, yoksa giriş yine çalışır", async () => {
    await connect(session);
    expect(localStorage.getItem("mozkantracker.desktop.account")).not.toContain("gizli");
    await disconnect();
    keychain = false;
    expect(await connect(session)).toBe(true);
  });

  it("bağlı profil silinince oturum kapanır", async () => {
    addProfile("Geçici");
    resetTrackerCache();
    await connect(session);
    await forgetProfile(JSON.parse(localStorage.getItem("mozkantracker.desktop.account")!).profileId);
    expect(localStorage.getItem("mozkantracker.desktop.account")).toBeNull();
    expect(invoke).toHaveBeenCalledWith("account_request", { request: expect.objectContaining({ path: "/api/auth/sign-out" }) });
  });
});

describe("kodla giriş", () => {
  const grant = { device_code: "d", user_code: "ABCDEFGH", verification_uri_complete: "https://watch.mozkan.com.tr/hesap?user_code=ABCDEFGH", expires_in: 600, interval: 3 };
  const answers = (...tokens: object[]) => invoke.mockImplementation(async (_: string, { request: r }: { request: { path: string } }) => {
    const body = r.path.endsWith("/code") ? grant : r.path.endsWith("/token") ? tokens.shift() : { user };
    return { status: 200, rev: null, body: JSON.stringify(body) };
  });
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("onaylanana kadar bekler", async () => {
    answers({ error: "authorization_pending" }, { error: "slow_down" }, { access_token: "gizli" });
    const onCode = vi.fn();
    const result = login(onCode, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toEqual(session);
    expect(onCode).toHaveBeenCalledWith({ code: "ABCDEFGH", url: grant.verification_uri_complete });
  });

  it("reddedilince söyler, vazgeçilince durur", async () => {
    answers({ error: "access_denied" });
    const denied = expect(login(() => {}, new AbortController().signal)).rejects.toThrow("reddedildi");
    await vi.advanceTimersByTimeAsync(5000);
    await denied;
    answers();
    const controller = new AbortController();
    const cancelled = login(() => {}, controller.signal);
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    expect(await cancelled).toBeNull();
  });
});

describe("hesap resmi ve kapağı", () => {
  const AVATAR = "data:image/webp;base64,AAAA";
  const stored = () => localStorage.getItem("mozkantracker.desktop.account_avatar");
  const site = (photos: Record<string, { status: number; body: string }>) => {
    const sync = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (name: string, args: { request: { method: string; path: string; token?: string; user?: string } }) => {
      const { path, token, user: id } = args.request;
      if (path === "/api/account") return { status: 200, rev: null, body: JSON.stringify({ user: { ...user, name: "Yeni ad" } }) };
      if (!photos[path]) return sync(name, args);
      expect([token, id]).toEqual(["gizli", user.id]);
      return { rev: null, ...photos[path] };
    });
  };

  it("sitedeki adı ve resmi alır, çıkınca siler", async () => {
    site({ "/api/avatar": { status: 200, body: AVATAR }, "/api/cover": { status: 204, body: "" } });
    await connect(session);
    await vi.waitFor(() => expect(stored()).toContain(AVATAR));
    expect(localStorage.getItem("mozkantracker.desktop.account")).toContain("Yeni ad");
    await disconnect();
    expect(stored()).toBeNull();
  });

  it("tanınmayan resmi kullanmaz, sunucuya ulaşılamazsa eldekini korur", async () => {
    site({ "/api/avatar": { status: 200, body: "https://kotu.example/x.png" }, "/api/cover": { status: 204, body: "" } });
    await connect(session);
    // connect, adı ve resmi arka planda alır; ikisi aynı anda yazılır.
    await vi.waitFor(() => expect(localStorage.getItem("mozkantracker.desktop.account")).toContain("Yeni ad"));
    expect(stored()).toBeNull();
    localStorage.setItem("mozkantracker.desktop.account_avatar", JSON.stringify({ userId: user.id, image: AVATAR }));
    resetAccountForTests();
    site({ "/api/avatar": { status: 503, body: "" }, "/api/cover": { status: 503, body: "" } });
    await refreshAccount();
    expect(stored()).toContain(AVATAR);
  });
});
