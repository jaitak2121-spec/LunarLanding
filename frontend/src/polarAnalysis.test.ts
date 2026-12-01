import { expect, test } from "vitest";
import { robustness, score, summarize, type PolarSite } from "./polarAnalysis";

const site: PolarSite = {
  id: "example",
  name: "Example",
  lat: -89,
  lon: 0,
  x: 0.5,
  y: 0.5,
  elevation_m: 0,
  slopes: [2, 8, 12],
  horizon: [],
  hours: [
    [0, 2, 0, 0, 2, 0],
    [0, 2, 1, 0, 2, 0],
    [0, 2, 3, 0, 2, 0],
    [0, 2, 1, 0, 1, 1],
  ],
};

test("counts terrain-corrected visibility and only consecutive shared hours", () => {
  const result = summarize(site, 0, 4, 8);
  expect(result.flat).toBe(2 / 3);
  expect(result.both).toBe(0.5);
  expect(result.smooth).toBe(1);
  expect(result.windows).toEqual([{ start: 0, end: 2 }]);
  expect(result.longest).toBe(2);
  expect(summarize(site, 1, 4, 8).longest).toBe(1);
});

test("scores are absolute and the sweep shares tied first places", () => {
  const equal = { ...site, id: "equal" };
  expect(robustness([site, equal], 0, 4).scenarios).toBe(198);
  expect(robustness([site, equal], 0, 4).wins.get(site.id)).toBe(99);
  expect(score(summarize(site, 0, 4, 8), [0, 10, 0])).toBe(75);
  expect(score(summarize(site, 0, 4, 8), [0, 0, 0])).toBeNull();
});
