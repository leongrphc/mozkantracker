import { describe, expect, it } from "vitest";
import { SOURCE_URL, buildSource, privacyPermissions } from "./altstore-source.mjs";

const ipa = (n) => ({ name: `mozkantracker-ios-${n}.ipa`, browser_download_url: `https://gh/${n}.ipa`, size: 42 });

describe("AltStore source", () => {
  it("lists iOS builds newest first and skips desktop, draft and IPA-less releases", () => {
    const source = buildSource(
      [
        { tag_name: "v0.6.3", assets: [{ name: "app.exe", browser_download_url: "x", size: 1 }] },
        { tag_name: "ios-v0.6.3-9", published_at: "2026-12-17T10:00:00Z", body: "", assets: [ipa("0.6.3-9")] },
        { tag_name: "ios-v0.6.3-12", published_at: "2026-12-19T10:00:00Z", body: "Yenilikler", assets: [ipa("0.6.3-12")] },
        { tag_name: "ios-v0.5.0-20", published_at: "2026-11-01T10:00:00Z", assets: [ipa("0.5.0-20")] },
        { tag_name: "ios-v0.7.0-30", draft: true, assets: [ipa("0.7.0-30")] },
        { tag_name: "ios-v0.6.4-13", assets: [] },
        { tag_name: "ios-source", assets: [{ name: "altstore.json", browser_download_url: "y", size: 1 }] },
      ],
      { CFBundleIdentifier: "com.mozkantracker.ios", MinimumOSVersion: "15.0" },
    );

    expect(source.sourceURL).toBe(SOURCE_URL);
    const [app] = source.apps;
    expect(app.bundleIdentifier).toBe("com.mozkantracker.ios");
    expect(app.versions.map((v) => `${v.version}-${v.buildVersion}`)).toEqual(["0.6.3-12", "0.6.3-9", "0.5.0-20"]);
    expect(app.versions[0]).toMatchObject({
      downloadURL: "https://gh/0.6.3-12.ipa",
      size: 42,
      localizedDescription: "Yenilikler",
      minOSVersion: "15.0",
    });
    expect(app.versions[1].localizedDescription).toBe("Derleme 9");
  });

  it("declares exactly the usage descriptions the IPA has", () => {
    expect(
      privacyPermissions({
        NSLocalNetworkUsageDescription: "Chromecast",
        NSBonjourServices: ["_googlecast._tcp"],
        UIFileSharingEnabled: true,
      }),
    ).toEqual({ NSLocalNetworkUsageDescription: "Chromecast" });
  });
});
