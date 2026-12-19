import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const keychain = new Map<string, string>();
let keychainWorks = true;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args: { account?: string; value?: string } = {}) => {
    if (cmd === "secret_available") return true;
    if (!keychainWorks) throw new Error("denied");
    if (cmd === "secret_get") return keychain.get(args.account!) ?? null;
    if (cmd === "secret_set") return void keychain.set(args.account!, args.value!);
    if (cmd === "secret_delete") return void keychain.delete(args.account!);
    throw new Error(cmd);
  }),
}));
vi.mock("../platform", () => ({ isTauriRuntime: () => true, isIOS: () => false }));

const { forgetGistToken, getGistConfig, loadGistConfig, setGistConfig } = await import("../cloud-sync");
const { addProfile, switchProfile } = await import("../profiles");
const { resetSecretStoreForTests } = await import("../secret-store");

const KEY = "mozkantracker.desktop.gist_sync";

describe("Gist token in the keychain", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    keychain.clear();
    keychainWorks = true;
    resetSecretStoreForTests();
    switchProfile("default");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the token out of local storage", async () => {
    await setGistConfig({ token: "ghp_secret", gistId: "A" });
    expect(localStorage.getItem(KEY)).not.toContain("ghp_secret");
    expect(getGistConfig()).toEqual({ token: "", gistId: "A" });
    expect(await loadGistConfig()).toEqual({ token: "ghp_secret", gistId: "A" });
  });

  it("moves a token saved by an older version", async () => {
    localStorage.setItem(KEY, JSON.stringify({ token: "ghp_old", gistId: "A" }));
    expect((await loadGistConfig()).token).toBe("ghp_old");
    expect(localStorage.getItem(KEY)).not.toContain("ghp_old");
    expect([...keychain.values()]).toEqual(["ghp_old"]);
  });

  it("falls back to local storage when the keychain refuses", async () => {
    keychainWorks = false;
    await setGistConfig({ token: "ghp_secret", gistId: "A" });
    expect(getGistConfig().token).toBe("ghp_secret");
    localStorage.setItem(KEY, JSON.stringify({ token: "ghp_old", gistId: "A" }));
    expect((await loadGistConfig()).token).toBe("ghp_old");
    expect(getGistConfig().token).toBe("ghp_old");
  });

  it("keeps one token per profile and forgets a removed profile's", async () => {
    await setGistConfig({ token: "ghp_main", gistId: "A" });
    const other = addProfile("B");
    await setGistConfig({ token: "ghp_b", gistId: "B" });
    expect((await loadGistConfig()).token).toBe("ghp_b");
    switchProfile("default");
    expect((await loadGistConfig()).token).toBe("ghp_main");
    await forgetGistToken(other.id);
    expect([...keychain.values()]).toEqual(["ghp_main"]);
  });

  it("clearing the token removes it from the keychain", async () => {
    await setGistConfig({ token: "ghp_secret", gistId: "A" });
    await setGistConfig({ token: "", gistId: "A" });
    expect(keychain.size).toBe(0);
  });
});
