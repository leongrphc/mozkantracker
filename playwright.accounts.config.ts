import { defineConfig, devices } from "@playwright/test";

// Hesap testleri D1 ister; bu yüzden `next dev` yerine Worker derlemesiyle çalışır.
// Önce: .dev.vars.example -> .dev.vars ve `npm run db:local`.
export default defineConfig({
  testDir: "./e2e-accounts",
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:3001", ...devices["Desktop Chrome"] },
  webServer: {
    command: "npm run dev:vinext",
    url: "http://localhost:3001/api/account",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
