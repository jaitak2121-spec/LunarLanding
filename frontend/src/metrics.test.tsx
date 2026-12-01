import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Metrics } from "./main";
import { display } from "./data";
it("displays measured zero and negative returns and distinguishes missing data", () => {
  const html = renderToStaticMarkup(
    <Metrics
      items={[
        ["Return", display(-32.25)],
        ["Steps", 0],
        ["Missing", display(undefined)],
      ]}
    />,
  );
  for (const value of ["-32.25", ">0<", "—"]) expect(html).toContain(value);
});

import { EpisodeLesson } from "./EpisodeLesson";
import { TrainingDetails } from "./TrainingDetails";
import type { Run } from "./data";

it("explains how to generate a recorded example in an empty learning center", () => {
  expect(renderToStaticMarkup(<EpisodeLesson episodes={[]} />)).toContain(
    "Complete an episode",
  );
});

it("renders historical training records without stored logs or resource samples", () => {
  const legacy: Run = {
    id: "legacy",
    kind: "training",
    created: "2026-01-01",
    algorithm: "PPO",
    config: { seed: 1 },
    status: "completed",
    steps: 256,
    versions: {},
  };
  const html = renderToStaticMarkup(
    <TrainingDetails run={legacy} runs={[legacy]} />,
  );
  expect(html).toContain("No log entries recorded");
  expect(html).toContain("Unavailable");
});
