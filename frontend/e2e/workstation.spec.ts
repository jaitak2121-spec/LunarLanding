import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Run } from "../src/data";

test("record, replay, train, evaluate, export and remove a checkpoint", async ({
  page,
  request,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const getRuns = async (): Promise<Run[]> =>
    (await request.get("/api/runs")).json();
  const nav = async (name: string) =>
    page
      .getByRole("navigation")
      .getByRole("button", { name, exact: true })
      .click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await expect(
    page.getByText("Backend connected", { exact: false }),
  ).toBeVisible();
  await nav("Simulation laboratory");
  await button("Run simulation").click();
  const lander = page.getByRole("img", { name: /3D lander at step/ });
  await expect(lander).toBeVisible();
  await expect
    .poll(async () =>
      Number((await lander.getAttribute("aria-label"))?.split(" ").pop()),
    )
    .toBeGreaterThanOrEqual(40);
  await button("Pause").click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const viewport = await page.locator(".viewport").boundingBox();
  const image = await lander.boundingBox();
  expect(image!.y + image!.height).toBeLessThanOrEqual(
    viewport!.y + viewport!.height + 1,
  );
  await page.screenshot({
    path: testInfo.outputPath("simulation.png"),
    fullPage: true,
  });
  const beforeZoom = await lander.screenshot();
  await button("Zoom in").click();
  await expect
    .poll(async () => (await lander.screenshot()).equals(beforeZoom))
    .toBe(false);
  await button("Zoom out").click();
  await button("Follow lander").click();
  await expect(button("Follow lander")).toHaveAttribute("aria-pressed", "true");
  await button("Reset camera").click();
  await expect(button("Follow lander")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByLabel("View mode").selectOption({ label: "Native 2D" });
  await expect(page.getByAltText(/Gymnasium lander at step/)).toBeVisible();
  await page.getByLabel("View mode").selectOption({ label: "3D terrain" });
  await expect(lander).toBeVisible();
  await page.getByLabel("Speed").selectOption("4");
  await button("Play").click();
  await expect(button("Replay")).toBeVisible();
  const simulation = (await getRuns()).find((r) => r.kind === "simulation")!;
  expect(simulation.config.seed).toBe(42);
  await expect(page.locator(".metrics").first()).toContainText(
    simulation.reward!.toLocaleString(undefined, { maximumFractionDigits: 2 }),
  );
  await page.reload();
  await nav("Simulation laboratory");
  await page.getByLabel("Saved replay").selectOption(simulation.id);
  await expect(button("Replay")).toBeVisible();
  await button("Reset").click();
  await expect(
    page.getByRole("img", { name: "3D lander at step 0", exact: true }),
  ).toBeVisible();

  await nav("Training laboratory");
  await page.getByLabel("Interaction budget").fill("4096");
  await button("Start training").click();
  await expect(
    page.getByText("Final checkpoint saved and reloaded."),
  ).toBeVisible();
  const trained = (await getRuns()).find((r) => r.kind === "training")!;
  expect(trained.status).toBe("completed");
  await nav("Model library");
  const card = page
    .getByRole("article")
    .filter({ hasText: trained.id.slice(0, 8) });
  await card.getByRole("button", { name: "Run simulation" }).click();
  await expect(lander).toBeVisible();
  await button("Reset").click();
  await nav("Experiment comparison");
  await page.getByLabel("Seed", { exact: true }).fill("1000");
  await page.getByLabel("Episodes", { exact: true }).fill("10");
  for (const model of ["", trained.id]) {
    await page.getByLabel("Policy").selectOption(model);
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/evaluate") && r.request().method() === "POST",
    );
    await button("Evaluate policy").click();
    const result: Run = await (await response).json();
    const summary = page
      .locator("summary")
      .filter({ hasText: result.id.slice(0, 8) });
    await expect(summary).toContainText(
      result.mean!.toLocaleString(undefined, { maximumFractionDigits: 2 }),
    );
    await summary.click();
    await expect(summary.locator("..")).toContainText("95% bootstrap interval");
    await page.getByLabel("Inspect evaluation").selectOption(result.id);
  }
  await page.screenshot({
    path: testInfo.outputPath("comparison.png"),
    fullPage: true,
  });
  await nav("Research center");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export JSON" }).click();
  const exported: Run[] = JSON.parse(
    await readFile((await (await download).path())!, "utf8"),
  );
  expect(exported.filter((r) => r.kind === "evaluation")).toHaveLength(2);
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV", exact: true }).click();
  const csv = await readFile((await (await csvDownload).path())!, "utf8");
  for (const run of exported) expect(csv).toContain(run.id);
  await nav("Learning center");
  await page.getByLabel("Recorded episode").selectOption(simulation.id);
  await page.getByRole("slider", { name: "Recorded frame" }).press("End");
  await expect(
    page.getByRole("img", {
      name: "3D lander at step " + simulation.steps,
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Explore a concept").selectOption("Reward");
  await expect(
    page.getByRole("heading", { name: "Reward", exact: true }),
  ).toBeVisible();
  await nav("Training laboratory");
  await page.getByLabel("Interaction budget").fill("1048576");
  await button("Start training").click();
  await button("Stop job").click();
  await expect
    .poll(async () => (await getRuns()).some((r) => r.status === "stopped"))
    .toBe(true);
  await nav("Model library");
  page.once("dialog", (dialog) => dialog.dismiss());
  await card.getByRole("button", { name: "Delete model" }).click();
  await expect(card).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Delete model" }).click();
  await expect(card).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await nav("Dashboard");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("a browser without WebGL can still run and replay an episode", async ({
  page,
}) => {
  // Disable only the graphics capability in this browser. The server and frames are real.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === "webgl" || kind === "webgl2") return null;
      return Reflect.apply(original, this, [kind, ...args]);
    } as typeof original;
  });
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Simulation laboratory" })
    .click();
  await page
    .getByRole("button", { name: "Run simulation", exact: true })
    .click();
  await expect(page.getByAltText(/Gymnasium lander at step/)).toBeVisible();
  await page.getByLabel("Speed").selectOption("4");
  await expect(
    page.getByRole("button", { name: "Replay", exact: true }),
  ).toBeVisible();
});

test("the showcase plays all three recorded outcomes in 3D without training", async ({
  page,
  request,
}) => {
  const showcase: Run[] = await (await request.get("/api/showcase")).json();
  const flights = [
    { id: "landed", action: "Watch landing", outcome: "Landed" },
    { id: "failed", action: "Watch failed approach", outcome: "Failed" },
    { id: "timeout", action: "Watch time limit", outcome: "Time limit" },
  ];
  expect(showcase.map(({ id }) => id).sort()).toEqual(
    flights.map(({ id }) => id).sort(),
  );
  const before: Run[] = await (await request.get("/api/runs")).json();
  for (const { id, action, outcome } of flights) {
    const summary = showcase.find((run) => run.id === id)!;
    await page.goto("/");
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Simulation laboratory", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("combobox", { name: "Speed", exact: true })
      .selectOption("4");
    await expect(
      page.getByRole("img", {
        name: "3D lander at step " + summary.steps,
        exact: true,
      }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".metrics").first()).toContainText(outcome);
  }
  const after: Run[] = await (await request.get("/api/runs")).json();
  expect(after).toEqual(before);
});

test("renders, evaluates and reloads a true 3D physics flight", async ({
  page,
  request,
}, testInfo) => {
  const terrain = await (await request.get("/api/moon/scene")).json();
  expect(terrain.published).toBeTruthy();
  await page.goto("/");
  await page
    .getByRole("button", { name: "3D Moon laboratory", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Flight policy" }),
  ).toHaveValue("published");
  const result = page.waitForResponse(
    (r) => r.url().endsWith("/api/moon/simulate") && r.ok(),
  );
  await page
    .getByRole("button", { name: "Fly 3D episode", exact: true })
    .click();
  const flight = await (await result).json();
  await expect(
    page.getByRole("img", { name: /3D physics lander at step/ }),
  ).toBeVisible();
  await page.getByRole("slider", { name: "3D flight timeline" }).press("End");
  await expect(
    page.getByRole("img", {
      name: "3D physics lander at step " + flight.steps,
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".moon-metrics")).toContainText("Landed");
  expect(
    flight.frames.some(
      (f: { position: number[] }) =>
        f.position[1] !== flight.frames[0].position[1],
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("moon-landing.png"),
    fullPage: true,
  });
  await page.reload();
  await page
    .getByRole("button", { name: "3D Moon laboratory", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Saved 3D replay" })
    .selectOption(flight.id);
  await expect(
    page.getByRole("img", { name: /3D physics lander at step/ }),
  ).toBeVisible();
  await page.getByRole("spinbutton", { name: "Evaluation episodes" }).fill("2");
  await page
    .getByRole("button", { name: "Evaluate 3D policy", exact: true })
    .click();
  await expect(
    page.getByRole("row").filter({ hasText: "Published 3D PPO" }),
  ).toBeVisible();
});

test("shows a simulated terrain impact and saves it for replay", async ({
  page,
}) => {
  await page.goto("/?lab=moon");
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/moon/simulate") && r.ok(),
  );
  await page
    .getByRole("button", { name: "Show crash landing", exact: true })
    .click();
  const flight = await (await response).json();
  expect(flight.outcome).toBe("Crash landing");
  await page.getByRole("slider", { name: "3D flight timeline" }).press("End");
  await expect(
    page.getByRole("img", {
      name: "3D physics lander at step " + flight.steps,
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".moon-metrics")).toContainText("Crash landing");
  await expect(
    page.getByText(/outside its approach speed limits/),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Saved 3D replay" }),
  ).toHaveValue(flight.id);
});

test("runs each scenario and recalculates the outcome for custom controls", async ({
  page,
  request,
}, testInfo) => {
  const scene = await (await request.get("/api/moon/scene")).json();
  await page.goto("/?lab=moon");
  const scenario = page.getByRole("combobox", { name: "Scenario preset" });
  const launch = page.getByRole("button", {
    name: "Fly 3D episode",
    exact: true,
  });
  async function flyAndCheck(expected: string) {
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/moon/simulate") && r.ok(),
    );
    await launch.click();
    const run = await (await response).json();
    await page.getByRole("slider", { name: "3D flight timeline" }).press("End");
    await expect(page.locator(".moon-metrics")).toContainText(expected);
    expect(run.outcome).toBe(expected);
    return run;
  }
  for (const preset of scene.scenarios) {
    await scenario.selectOption(preset.id);
    await flyAndCheck(preset.outcome);
    if (preset.id === "landing")
      await page.screenshot({
        path: testInfo.outputPath("moon-surface.png"),
        fullPage: true,
      });
  }
  await page.getByText("Flight parameters", { exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "Starting altitude (m)", exact: true })
    .fill("1.80");
  await page
    .getByRole("spinbutton", { name: "Fixed throttle (%)", exact: true })
    .fill("0");
  const custom = await flyAndCheck("Crash landing");
  expect(custom.frames[0].position[2]).toBe(1.8);
  expect(custom.config.controls.throttle).toBe(0);
});

test("maps measured South Pole terrain and compares selectable UTC windows", async ({
  page,
  request,
}, testInfo) => {
  await page.goto("/?lab=polar");
  await expect(
    page.getByRole("heading", { name: "South Pole planner", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByAltText("LOLA elevation hillshade of the lunar South Pole"),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Landing site" })
    .selectOption("haworth");
  await expect(
    page.getByRole("heading", { name: "Haworth", exact: true }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Map layer" }).selectOption("slope");
  await expect(
    page.getByAltText("LOLA-derived regional slope map"),
  ).toBeVisible();
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-12-06");
  await page.getByLabel("Through (UTC)", { exact: true }).fill("2026-12-12");
  await expect(page.getByText(/Inspect hour · 2026-12-06/)).toBeVisible();
  await page.getByRole("spinbutton", { name: "Terrain weight" }).fill("100");
  await expect(
    page.getByRole("row").filter({ hasText: "Nobile Rim 1" }),
  ).toBeVisible();
  const exported = await request.get("/api/polar/haworth/hours.csv");
  expect(exported.ok()).toBe(true);
  expect((await exported.text()).trim().split("\n")).toHaveLength(745);
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-12-01");
  await page.getByLabel("Through (UTC)", { exact: true }).fill("2026-12-31");
  await page.getByRole("spinbutton", { name: "Terrain weight" }).fill("40");
  await page
    .getByRole("combobox", { name: "Landing site" })
    .selectOption("connecting");
  await expect(page.getByText("318 h", { exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("polar-planner.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
});

test("explains an airborne range exit and offers a verified landing", async ({
  page,
  request,
}, testInfo) => {
  await page.goto("/?lab=simulation");
  await page.getByRole("spinbutton", { name: "Seed", exact: true }).fill("6");
  await page
    .getByRole("combobox", { name: "Speed", exact: true })
    .selectOption("4");
  await page
    .getByRole("button", { name: "Run simulation", exact: true })
    .click();
  await expect(
    page.getByText("The lander crossed the edge of the test range.", {
      exact: false,
    }),
  ).toBeVisible();
  const runs = await (await request.get("/api/runs")).json();
  expect(
    runs.find((run: Run) => run.kind === "simulation" && run.config.seed === 6)
      .end_reason,
  ).toBe("range_exit");
  await expect(
    page.getByRole("img", { name: /3D lander at step/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Watch successful landing", exact: true })
    .click();
  await expect(
    page.getByText("The lander came to rest.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel("View mode")).toHaveValue("3d");
  await page.screenshot({
    path: testInfo.outputPath("textured-planar-landing.png"),
    fullPage: true,
  });
});
