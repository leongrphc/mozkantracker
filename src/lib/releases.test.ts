import { describe, expect, it } from "vitest";
import { classifyReleaseAssets } from "./releases";

describe("classifyReleaseAssets", () => {
  it("groups Windows, macOS and Linux installers while ignoring signatures and updater manifests", () => {
    const classified = classifyReleaseAssets([
      { name: "latest.json", url: "https://example.com/latest.json", size: 1200 },
      { name: "mozkantracker_0.4.0_x64-setup.exe.sig", url: "https://example.com/setup.sig", size: 200 },
      { name: "mozkantracker_0.4.0_x64-setup.exe", url: "https://example.com/setup.exe", size: 18_000_000 },
      { name: "mozkantracker_0.4.0_aarch64.dmg", url: "https://example.com/arm.dmg", size: 22_000_000 },
      { name: "mozkantracker_0.4.0_x64.dmg", url: "https://example.com/x64.dmg", size: 23_000_000 },
      { name: "mozkantracker_0.4.0_amd64.AppImage", url: "https://example.com/app.AppImage", size: 75_000_000 },
      { name: "mozkantracker_0.4.0_amd64.deb", url: "https://example.com/app.deb", size: 25_000_000 },
    ]);

    expect(classified.windows?.name).toBe("mozkantracker_0.4.0_x64-setup.exe");
    expect(classified.macArm?.name).toBe("mozkantracker_0.4.0_aarch64.dmg");
    expect(classified.macIntel?.name).toBe("mozkantracker_0.4.0_x64.dmg");
    expect(classified.mac?.name).toBe("mozkantracker_0.4.0_aarch64.dmg");
    expect(classified.linuxAppImage?.name).toBe("mozkantracker_0.4.0_amd64.AppImage");
    expect(classified.linuxDeb?.name).toBe("mozkantracker_0.4.0_amd64.deb");
  });
});
