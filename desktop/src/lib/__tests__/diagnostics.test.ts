import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("../tauri-api", () => ({
  isTauriRuntime: () => true,
  isIOS: () => false,
  desktopApi: {
    diagnosticsReport: async () => ({
      appVersion: "0.1.0",
      tauriVersion: "2.9.0",
      os: "windows",
      arch: "x86_64",
      logPath: "~\\AppData\\Local\\com.mozkantracker.desktop\\logs\\mozkantracker.log",
      logTail: "[INFO] canlı tv: 40 kanaldan 12 tanesi yayında",
    }),
  },
}));
vi.mock("../player-prefs", () => ({ getDisabledProviders: () => ["dizibox"] }));

const { buildDiagnostics } = await import("../diagnostics");

describe("diagnostics text", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the version, system, settings and the log tail", async () => {
    vi.stubGlobal("window", { screen: { width: 1920, height: 1080 }, devicePixelRatio: 1.5 });
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Test" });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    const text = await buildDiagnostics();
    expect(text).toContain("mozkantracker 0.1.0 · windows x86_64 · Tauri 2.9.0");
    expect(text).toContain("ekran 1920x1080@1.5");
    expect(text).toContain("Kapalı kaynaklar: dizibox");
    expect(text).toMatch(/--- günlüğün son satırları ---\n\[INFO\] canlı tv/);
  });
});
