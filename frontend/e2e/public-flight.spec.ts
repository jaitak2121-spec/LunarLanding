import { test, expect } from "@playwright/test";
import type { Flight } from "../src/MoonLab";

test("flies the trained PPO at five sites and restores each recorded flight", async ({ page }) => {
  // Reference contact speeds and decision counts from lunar.moon.moon_episode with the published actor.
  const native = [
    { site: "connecting", standard: [54, -.19312], fast: [53, -.44349] },
    { site: "shackleton", standard: [56, -.16879], fast: [54, -.43750] },
    { site: "de-gerlache", standard: [54, -.19059], fast: [51, -.45797] },
    { site: "haworth", standard: [56, -.17349], fast: [53, -.44550] },
    { site: "nobile", standard: [54, -.19818], fast: [51, -.45797] },
  ];
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.goto("./");
  const approach = page.getByRole("combobox", { name: "PPO approach", exact: true });
  const saved = page.getByRole("combobox", { name: "Saved 3D replay" });
  const site = page.getByRole("combobox", { name: "Landing site", exact: true });
  const timeline = page.getByRole("slider", { name: "3D flight timeline" });
  for (const trial of ["standard", "fast"] as const) {
    const outcome = trial === "fast" ? "Crash landing" : "Landed";
    await approach.selectOption("ppo-" + trial);
    await page.getByRole("button", { name: "Fly PPO at all 5 sites" }).click();
    const buttons = page.getByRole("group", { name: "Five-site PPO replays" }).getByRole("button");
    await expect(buttons).toHaveCount(5, { timeout: 30_000 });
    const records: Flight[] = await page.evaluate(() => JSON.parse(localStorage.getItem("lunarland-public-replays-v1")!));
    for (const [i, reference] of native.entries()) {
      const record = records.find((r) => r.config.site === reference.site && r.config.approach === "ppo-" + trial)!;
      expect(record.algorithm).toBe("PPO");
      expect(record.steps).toBe(reference[trial][0]);
      expect(record.contact?.vertical_speed).toBeCloseTo(reference[trial][1], 4);
      expect(new Set(record.frames.slice(1).map((frame) => frame.throttle)).size).toBeGreaterThan(5);
      await buttons.nth(i).click();
      await expect(saved).toHaveValue(record.id);
      await expect(site).toHaveValue(reference.site);
      await timeline.press("End");
      await expect(page.locator(".moon-outcome")).toHaveText(outcome);
    }
  }
  const id = await saved.inputValue();
  await page.reload();
  await saved.selectOption(id);
  await expect(site).toHaveValue("nobile");
  await timeline.press("End");
  await expect(page.getByRole("status")).toContainText("approach speed limits");
  await page.getByRole("button", { name: "Replay 3D flight" }).click();
  await expect(page.getByRole("button", { name: "Pause 3D flight" })).toBeEnabled();
  expect(requests.filter((path) => path.endsWith("/ppo-actor.json"))).toHaveLength(1);
  expect(requests.filter((path) => path.startsWith("/api/"))).toEqual([]);
  await page.getByRole("button", { name: "Fly PPO here" }).click();
  await expect(saved).not.toHaveValue(id);
  await timeline.press("End");
  await expect(page.locator(".moon-outcome.impact")).toHaveText("Crash landing");
});

test("flies both outcomes at all five NASA sites with a static host", async ({ page }, testInfo) => {
  const apiRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  const site = page.getByRole("combobox", { name: "Landing site", exact: true });
  const timeline = page.getByRole("slider", { name: "3D flight timeline" });
  const metrics = page.locator(".moon-metrics");
  const saved = page.getByRole("combobox", { name: "Saved 3D replay" });
  await expect(site).toHaveValue("connecting");
  for (const id of ["connecting", "shackleton", "de-gerlache", "haworth", "nobile"]) {
    await site.selectOption(id);
    await expect(site).toHaveValue(id);
    for (const [button, outcome] of [["Fly soft landing", "Landed"], ["Show crash landing", "Crash landing"]]) {
      const previous = await saved.inputValue();
      await page.getByRole("button", { name: button, exact: true }).click();
      await expect(saved).not.toHaveValue(previous);
      await expect(timeline).toBeEnabled();
      await timeline.press("End");
      await expect(metrics).toContainText(outcome);
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
  }
  await expect(page.getByRole("status")).toContainText("approach speed limits");
  await page.getByRole("button", { name: "Site overview" }).click();
  await expect(page.getByRole("button", { name: "Flight view" })).toBeEnabled();
  await page.locator(".moon-viewport").screenshot({ path: testInfo.outputPath("nobile-relief.png") });
  await page.getByRole("button", { name: "Flight view" }).click();
  await page.locator(".moon-viewport").screenshot({ path: testInfo.outputPath("nobile-crash.png") });
  const crashId = await saved.inputValue();
  await page.reload();
  await saved.selectOption(crashId);
  await expect(site).toHaveValue("nobile");
  await timeline.press("End");
  await expect(metrics).toContainText("Crash landing");

  await page.getByText("Flight parameters", { exact: true }).click();
  await page.getByLabel("Set starting pose and velocity").check();
  await page.getByLabel("Starting altitude (m)").fill("1.8");
  await page.getByLabel("X velocity (m/s)").fill("1.5");
  await page.getByLabel("Vertical velocity (m/s)").fill("0");
  await page.getByLabel("Fixed throttle (%)").fill("50");
  await page.getByRole("button", { name: "Fly 3D episode", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause 3D flight" })).toBeEnabled();
  await timeline.press("End");
  await expect(metrics).toContainText("Out of bounds");
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("opens the planner and showcase, trains, evaluates and flies a saved checkpoint", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  const replay = page.getByRole("combobox", { name: "Saved 3D replay" });
  await page.getByRole("button", { name: "Fly PPO here" }).click();
  await expect(replay).not.toHaveValue("");
  const original = await replay.inputValue();
  await page.getByRole("link", { name: "South Pole planner", exact: true }).click();
  await page.getByRole("combobox", { name: "Map layer" }).selectOption("slope");
  const map = page.getByRole("img", { name: "LOLA-derived regional slope map" });
  await expect.poll(() => map.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const csv = page.getByRole("link", { name: /CSV/i }).first();
  const response = await page.request.get((await csv.getAttribute("href"))!);
  expect((await response.text()).split("\n")[0]).toContain("sun_horizon_deg");
  await page.getByRole("link", { name: "Landing showcase" }).click();
  for (const name of ["Watch landing","Watch failed approach","Watch time limit"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause recording" })).toBeVisible();
    await page.getByRole("slider", { name: "Recording timeline" }).press("End");
    await expect(page.getByRole("button", { name: "Play recording" })).toBeVisible();
  }
  await page.getByRole("link", { name: "PPO training and evaluation" }).click();
  const episodes = page.getByRole("spinbutton", { name: "Episodes", exact: true });
  await episodes.fill("4");
  await page.getByRole("button", { name: "Train PPO", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Checkpoint saved", { timeout: 45_000 });
  const checkpoint = await page.getByRole("combobox", { name: "Policy", exact: true }).inputValue();
  await page.getByRole("combobox", { name: "Experiment", exact: true }).selectOption("evaluation");
  await episodes.fill("2");
  await page.getByRole("button", { name: "Evaluate policy" }).click();
  await expect(page.getByRole("status")).toContainText("Evaluation saved");
  await page.getByRole("link", { name: "Experiment comparison" }).click();
  await expect(page.getByText(/Evaluation seeds 3000–3001/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Evaluation seeds 3000–3001/)).toBeVisible();
  await page.getByRole("link", { name: "3D simulator" }).click();
  await replay.selectOption(original);
  await page.getByRole("combobox", { name: "Flight policy", exact: true }).selectOption(checkpoint);
  await page.getByRole("button", { name: "Fly 3D episode" }).click();
  await expect(replay).not.toHaveValue(original);
  const records: Flight[] = await page.evaluate(() => JSON.parse(localStorage.getItem("lunarland-public-replays-v1")!));
  expect(records.map((record) => record.config.model)).toEqual([checkpoint, "published"]);
  expect(records[0].frames).not.toEqual(records[1].frames);
  expect(errors).toEqual([]);
});
