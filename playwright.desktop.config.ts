import { defineConfig, devices } from "@playwright/test";

// Masaüstü / iOS ön yüzü (desktop/, Vite) tarayıcıda, Tauri olmadan sınanır.
// iPhone profili kullanıcı ajanında "iPhone" taşıdığı için isIOS() true döner ve
// sekme çubuğu, uzun basma menüsü gibi iPhone'a özgü düzen açılır. Chromium
// kullanılır: CI'da ve Windows'ta WebKit kurulu değil, dokunma olayları aynı.
const { defaultBrowserType: _webkit, ...iPhone } = devices["iPhone 15"];
void _webkit;

export default defineConfig({
  testDir: "./e2e-desktop",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:1420",
    trace: "on-first-retry",
  },
  projects: [{ name: "iphone", use: { ...iPhone, browserName: "chromium" } }],
  webServer: {
    command: "npm --prefix desktop run dev",
    url: "http://127.0.0.1:1420",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
