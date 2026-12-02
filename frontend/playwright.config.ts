import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "workstation.spec.ts",
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: { baseURL: "http://127.0.0.1:15173", trace: "retain-on-failure" },
  webServer: [
    {
      command: "uv run --locked python -m frontend.e2e.server",
      cwd: "..",
      url: "http://127.0.0.1:18083/api/runs",
      gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
    },
    {
      command:
        "npm run build && npm exec -- vite preview --host 127.0.0.1 --port 15173 --strictPort",
      env: { LUNAR_API_URL: "http://127.0.0.1:18083" },
      url: "http://127.0.0.1:15173",
    },
  ],
});
