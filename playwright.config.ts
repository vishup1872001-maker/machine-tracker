import { defineConfig, devices } from "@playwright/test";
import "dotenv/config";

const PORT = 3200;
const testDb = process.env.TEST_DATABASE_URL!;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  projects: [
    {
      name: "phone",
      use: {
        ...devices["Pixel 7"],
        // Optional: use an already-installed Chromium instead of `npx playwright install`.
        launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
      },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: testDb,
      APP_BASE_URL: `http://localhost:${PORT}`,
      ATTACHMENTS_DIR: "/tmp/mt-e2e-attachments",
      FACTORY_TZ: process.env.FACTORY_TZ ?? "UTC",
      SESSION_SECRET: "e2e-secret",
    },
  },
});
