import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const check = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "0.3.0" }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
vi.mock("@tauri-apps/plugin-updater", () => ({
  check: () => check(),
  Update: class {
    version: string;
    body: string;
    constructor(meta: { version: string; body: string }) {
      this.version = meta.version;
      this.body = meta.body;
    }
  },
}));
vi.mock("../tauri-api", () => ({
  isTauriRuntime: () => true,
  isIOS: () => false,
  desktopApi: { latestRelease: vi.fn() },
}));

const { checkForAppUpdate, getUpdateChannel, setUpdateChannel } = await import("../updater");

describe("update channel", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    check.mockResolvedValue({ version: "0.3.1", body: "stable" });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    invoke.mockReset();
    check.mockReset();
  });

  it("uses the stable endpoint by default", async () => {
    expect(getUpdateChannel()).toBe("stable");
    const res = await checkForAppUpdate();
    expect(res).toMatchObject({ kind: "tauri-update", version: "0.3.1" });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("asks the beta endpoint when beta is on", async () => {
    setUpdateChannel("beta");
    invoke.mockResolvedValue({ rid: 1, version: "0.4.0-beta.1", body: "beta", currentVersion: "0.3.0" });
    const res = await checkForAppUpdate();
    expect(invoke).toHaveBeenCalledWith("check_beta_update");
    expect(res).toMatchObject({ kind: "tauri-update", version: "0.4.0-beta.1" });
    expect(check).not.toHaveBeenCalled();
  });

  it("falls back to stable when the beta endpoint is missing", async () => {
    setUpdateChannel("beta");
    invoke.mockRejectedValue(new Error("404"));
    const res = await checkForAppUpdate();
    expect(res).toMatchObject({ kind: "tauri-update", version: "0.3.1" });
  });

  it("reports up to date when beta has nothing newer", async () => {
    setUpdateChannel("beta");
    invoke.mockResolvedValue(null);
    expect(await checkForAppUpdate()).toMatchObject({ kind: "up-to-date" });
  });
});
