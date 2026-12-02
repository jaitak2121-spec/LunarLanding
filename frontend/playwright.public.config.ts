import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "public-flight.spec.ts",
  use: { baseURL: "http://127.0.0.1:15174/LunarLanding/" },
  webServer: {
    command: "npm exec -- vite preview --host 127.0.0.1 --port 15174 --strictPort --base /LunarLanding/ --outDir dist-public",
    url: "http://127.0.0.1:15174/LunarLanding/",
  },
});
