export type PolarSite = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  elevation_m: number;
  slopes: number[];
  horizon: number[];
  hours: [number, number, number, number, number, number][];
};
export type PolarAtlas = {
  start: string;
  count: number;
  resolution_m: number;
  range_km: number;
  observer_m: number;
  slope_radius_m: number;
  extent_km: number;
  sites: PolarSite[];
  sources: { terrain: string; coordinates: string; ephemeris: string };
  validation?: {
    samples: number;
    interpolation_mae: number;
    network_mae: number;
  };
};
export type Weights = [number, number, number];

export function summarize(
  site: PolarSite,
  first: number,
  last: number,
  slope: number,
) {
  const flat =
    site.slopes.filter((value) => value <= slope).length / site.slopes.length;
  const series = site.hours.slice(first, last).map((row, i) => {
    const solar = row[1] - row[2],
      earth = row[4] - row[5];
    return {
      hour: first + i,
      solar,
      earth,
      visible: solar > 0 && earth > 0,
      smooth: row[1] > 0 && row[4] > 0,
    };
  });
  const windows: { start: number; end: number }[] = [];
  for (const point of series) {
    if (!point.visible) continue;
    const prior = windows.at(-1);
    if (prior?.end === point.hour) prior.end++;
    else windows.push({ start: point.hour, end: point.hour + 1 });
  }
  return {
    flat,
    solar: series.filter((p) => p.solar > 0).length / series.length,
    earth: series.filter((p) => p.earth > 0).length / series.length,
    both: series.filter((p) => p.visible).length / series.length,
    smooth: series.filter((p) => p.smooth).length / series.length,
    longest: Math.max(0, ...windows.map((w) => w.end - w.start)),
    series,
    windows,
  };
}

export function score(
  metrics: { flat: number; solar: number; earth: number },
  weights: Weights,
) {
  const total = weights.reduce((a, b) => a + b, 0);
  return total
    ? ((metrics.flat * weights[0] +
        metrics.solar * weights[1] +
        metrics.earth * weights[2]) *
        100) /
        total
    : null;
}

export function robustness(sites: PolarSite[], first: number, last: number) {
  const wins = new Map(sites.map((site) => [site.id, 0]));
  let scenarios = 0;
  for (const threshold of [5, 8, 12]) {
    const stats = sites.map((site) => ({
      site,
      metrics: summarize(site, first, last, threshold),
    }));
    for (let flat = 0; flat <= 10; flat++) {
      for (let sun = 0; sun <= 10 - flat; sun++) {
        const scores = stats.map((row) => ({
          id: row.site.id,
          value: score(row.metrics, [flat, sun, 10 - flat - sun])!,
        }));
        const best = Math.max(...scores.map((row) => row.value));
        const leaders = scores.filter(
          (row) => Math.abs(row.value - best) < 1e-9,
        );
        for (const { id } of leaders)
          wins.set(id, wins.get(id)! + 1 / leaders.length);
        scenarios++;
      }
    }
  }
  return { wins, scenarios };
}
