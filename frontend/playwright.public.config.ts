import { defineConfig } from "@playwright/test";

const deployedURL = process.env.LUNAR_PUBLIC_TEST_URL;
export default defineConfig({
  testDir: "./e2e",
  testMatch: "public-flight.spec.ts",
  timeout: 120_000,
  expect: { timeout: deployedURL ? 30_000 : 5_000 },
  use: { baseURL: deployedURL ?? "http://127.0.0.1:15174/LunarLanding/" },
  webServer: deployedURL ? undefined : {
    command: "npm exec -- vite preview --host 127.0.0.1 --port 15174 --strictPort --base /LunarLanding/ --outDir dist-public",
    url: "http://127.0.0.1:15174/LunarLanding/",
  },
});
