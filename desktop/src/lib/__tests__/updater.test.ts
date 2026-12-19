import { beforeEach, describe, expect, it } from "vitest";
import {
  compareVersions,
  getAutoCheckUpdates,
  ALTSTORE_SOURCE_URL,
  parseIosTag,
  pickIosUpdate,
  sideloadSourceLinks,
  pickWindowsInstallerUrl,
  setAutoCheckUpdates,
} from "../updater";

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };
}

describe("updater helpers", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
    });
  });

  it("compares semantic versions with optional v prefix and lengths", () => {
    expect(compareVersions("v0.2.0", "0.1.0")).toBe(1);
    expect(compareVersions("0.1.0", "0.1.0")).toBe(0);
    expect(compareVersions("0.1.1", "v0.1.2")).toBe(-1);
    expect(compareVersions("1.0", "0.9.9")).toBe(1);
    expect(compareVersions("v0.2.0-beta.1", "0.2.0")).toBe(0);
  });

  it("picks Windows installer URL preferring .exe and skipping .sig", () => {
    const assets = [
      { name: "mozkantracker_0.2.0_x64-setup.exe.sig", url: "https://ex/sig", size: 10 },
      { name: "mozkantracker_0.2.0_x64_en-US.msi", url: "https://ex/app.msi", size: 100 },
      { name: "mozkantracker_0.2.0_x64-setup.exe", url: "https://ex/setup.exe", size: 100 },
    ];
    expect(pickWindowsInstallerUrl(assets)).toBe("https://ex/setup.exe");

    expect(
      pickWindowsInstallerUrl([
        { name: "app.msi.sig", url: "https://ex/sig", size: 10 },
        { name: "app.msi", url: "https://ex/app.msi", size: 100 },
      ]),
    ).toBe("https://ex/app.msi");

    expect(pickWindowsInstallerUrl([{ name: "latest.json", url: "https://ex/j", size: 1 }])).toBeUndefined();
  });

  it("defaults auto-check updates to true and persists changes", () => {
    expect(getAutoCheckUpdates()).toBe(true);
    setAutoCheckUpdates(false);
    expect(getAutoCheckUpdates()).toBe(false);
    setAutoCheckUpdates(true);
    expect(getAutoCheckUpdates()).toBe(true);
  });

  it("parses iOS tags and ignores desktop tags", () => {
    expect(parseIosTag("ios-v0.6.3-12")).toEqual({ version: "0.6.3", build: 12 });
    expect(parseIosTag("v0.6.3")).toBeNull();
    expect(parseIosTag("ios-v0.6.3")).toBeNull();
  });

  it("offers only newer iOS builds, never desktop releases", () => {
    const releases = [
      { tag_name: "v0.6.3", html_url: "https://gh/v0.6.3", assets: [] },
      {
        tag_name: "ios-v0.6.3-12",
        html_url: "https://gh/ios-12",
        body: "notlar",
        assets: [{ name: "mozkantracker-ios-0.6.3-12.ipa", browser_download_url: "https://gh/12.ipa", size: 1 }],
      },
      { tag_name: "ios-v0.6.3-9", html_url: "https://gh/ios-9", assets: [] },
      { tag_name: "ios-v0.6.4-13", html_url: "https://gh/ios-13", draft: true, assets: [] },
    ];

    // Eski IPA (0.1.0) masaüstünün v0.6.3'ünü değil, en yeni iOS derlemesini görür.
    expect(pickIosUpdate(releases, "0.1.0", 4)).toMatchObject({
      version: "0.6.3",
      build: 12,
      pageUrl: "https://gh/ios-12",
      ipaUrl: "https://gh/12.ipa",
      notes: "notlar",
    });
    // Aynı sürümde derleme numarası karar verir; taslaklar sayılmaz.
    expect(pickIosUpdate(releases, "0.6.3", 9)?.build).toBe(12);
    expect(pickIosUpdate(releases, "0.6.3", 12)).toBeNull();
    expect(pickIosUpdate(releases, "0.7.0", 1)).toBeNull();
    expect(pickIosUpdate([releases[0]!], "0.1.0", 1)).toBeNull();
  });

  it("builds SideStore and AltStore deep links for the source", () => {
    const links = sideloadSourceLinks();
    expect(links.sidestore).toBe(`sidestore://source?url=${encodeURIComponent(ALTSTORE_SOURCE_URL)}`);
    expect(links.altstore.startsWith("altstore://source?url=https%3A%2F%2Fgithub.com%2F")).toBe(true);
  });
});
