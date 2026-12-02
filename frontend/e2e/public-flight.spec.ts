import { test, expect } from "@playwright/test";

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
  await expect(site).toHaveValue("connecting");
  for (const id of ["connecting", "shackleton", "de-gerlache", "haworth", "nobile"]) {
    await site.selectOption(id);
    await expect(site).toHaveValue(id);
    for (const [button, outcome] of [["Fly soft landing", "Landed"], ["Show crash landing", "Crash landing"]]) {
      await page.getByRole("button", { name: button, exact: true }).click();
      await expect(page.getByRole("button", { name: "Pause 3D flight" })).toBeEnabled();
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
  const saved = page.getByRole("combobox", { name: "Saved 3D replay" });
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
  await page.getByLabel("Fixed throttle (%)").fill("50");
  await page.getByRole("button", { name: "Fly 3D episode", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause 3D flight" })).toBeEnabled();
  await timeline.press("End");
  await expect(metrics).toContainText("Out of bounds");
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});
