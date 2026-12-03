import { useEffect, useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { request, display } from "./data";
import {
  robustness,
  score,
  summarize,
  type PolarAtlas,
  type Weights,
} from "./polarAnalysis";

const percent = (part: number) => display(part * 100) + "%";
const DAY = 86_400_000;
const HOUR = 3_600_000;

export default function PolarPlanner() {
  const [atlas, setAtlas] = useState<PolarAtlas>();
  const [failure, setFailure] = useState("");
  const [siteId, selectSite] = useState("connecting");
  const [layer, setLayer] = useState("relief");
  const [firstDay, setFirstDay] = useState("");
  const [lastDay, setLastDay] = useState("");
  const [threshold, setThreshold] = useState(8);
  const [weights, setWeights] = useState<Weights>([40, 35, 25]);
  const [selectedHour, setHour] = useState(0);

  useEffect(() => {
    let current = true;
    request<PolarAtlas>("polar/atlas")
      .then((data) => {
        if (current) setAtlas(data);
      })
      .catch((error) => {
        if (current) setFailure(String(error));
      });
    return () => {
      current = false;
    };
  }, []);
  const start = Date.parse(atlas?.start ?? "");
  const first = firstDay
    ? Math.max(0, Math.round((Date.parse(firstDay) - start) / HOUR))
    : 0;
  const last = lastDay
    ? Math.min(
        atlas?.count ?? 0,
        Math.round((Date.parse(lastDay) + DAY - start) / HOUR),
      )
    : (atlas?.count ?? 0);
  const valid = last > first;
  const rows = useMemo(
    () =>
      atlas && valid
        ? atlas.sites.map((site) => ({
            site,
            metrics: summarize(site, first, last, threshold),
          }))
        : [],
    [atlas, first, last, threshold, valid],
  );
  const comparison = useMemo(
    () => (atlas && valid ? robustness(atlas.sites, first, last) : null),
    [atlas, first, last, valid],
  );
  const ranked = rows
    .map((row) => ({ ...row, score: score(row.metrics, weights) }))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const row = ranked.find((item) => item.site.id === siteId);
  const hour = Math.min(last - 1, Math.max(first, selectedHour));
  const when = (offset: number) =>
    new Date(start + offset * HOUR)
      .toISOString()
      .slice(0, 16)
      .replace("T", " ");
  if (!atlas)
    return failure ? (
      <p role="alert">{failure}</p>
    ) : (
      <p role="status">Loading the South Pole atlas…</p>
    );

  const dates = {
    min: when(0).slice(0, 10),
    max: when(atlas.count - 1).slice(0, 10),
  };
  return (
    <div className="polar-planner">
      <p>
        Compare five lunar South Pole sites by slope, sunlight and direct Earth
        visibility. The atlas covers December 2026 in UTC.
      </p>
      <section className="polar-controls">
        <div className="controls">
          <label>
            Landing site
            <select
              value={siteId}
              onChange={(event) => selectSite(event.target.value)}
            >
              {atlas.sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            From (UTC)
            <input
              type="date"
              {...dates}
              value={firstDay || dates.min}
              onChange={(e) => setFirstDay(e.target.value)}
            />
          </label>
          <label>
            Through (UTC)
            <input
              type="date"
              {...dates}
              value={lastDay || dates.max}
              onChange={(e) => setLastDay(e.target.value)}
            />
          </label>
          <label>
            Map layer
            <select value={layer} onChange={(e) => setLayer(e.target.value)}>
              <option value="relief">Elevation relief</option>
              <option value="slope">Regional slope</option>
              <option value="visibility">
                Site visibility at selected hour
              </option>
            </select>
          </label>
        </div>
        {!valid && (
          <p role="alert">Choose a start date on or before the end date.</p>
        )}
      </section>
      <div className="polar-grid">
        <section
          className="polar-map-section"
          aria-label="Map of the lunar South Pole"
        >
          <div className="polar-map">
            <img
              src={
                import.meta.env.BASE_URL + (layer === "slope" ? "polar/slope.webp" : "polar/relief.webp")
              }
              alt={
                layer === "slope"
                  ? "LOLA-derived regional slope map"
                  : "LOLA elevation hillshade of the lunar South Pole"
              }
            />
            {atlas.sites.map((site, i) => {
              const state = valid ? site.hours[hour] : undefined;
              const both = state && state[1] > state[2] && state[4] > state[5];
              return (
                <button
                  key={site.id}
                  className={
                    layer === "visibility" && both ? "joint-visible" : undefined
                  }
                  aria-label={"Select " + site.name}
                  title={site.name}
                  aria-pressed={site.id === siteId}
                  style={{ left: site.x * 100 + "%", top: site.y * 100 + "%" }}
                  onClick={() => selectSite(site.id)}
                >
                  {i + 1}
                </button>
              );
            })}
            <div
              className="polar-scale"
              style={{ width: (100 * 50) / (2 * atlas.extent_km) + "%" }}
            >
              50 km
            </div>
          </div>
          <small>
            {layer === "slope"
              ? "Teal to orange · 0° to 19° or greater"
              : layer === "visibility" && valid
                ? "Green marks sites with both bodies visible at " +
                  when(hour) +
                  " UTC"
                : "South polar stereographic · shaded DEM relief"}
          </small>
        </section>
        <section className="polar-readout">
          {row && (
            <>
              <h2>{row.site.name}</h2>
              <p>
                {display(-row.site.lat)}° S · {display(Math.abs(row.site.lon))}°{" "}
                {row.site.lon < 0 ? "W" : "E"}
                <br />
                {display(row.site.elevation_m)} m relative to the lunar
                reference radius
              </p>
              <dl>
                <div>
                  <dt>Sun above skyline</dt>
                  <dd>{percent(row.metrics.solar)}</dd>
                </div>
                <div>
                  <dt>Earth above skyline</dt>
                  <dd>{percent(row.metrics.earth)}</dd>
                </div>
                <div>
                  <dt>Both visible</dt>
                  <dd>{percent(row.metrics.both)}</dd>
                </div>
                <div>
                  <dt>Longest joint window</dt>
                  <dd>{row.metrics.longest} h</dd>
                </div>
                <div>
                  <dt>Both above a 0° horizon</dt>
                  <dd>{percent(row.metrics.smooth)}</dd>
                </div>
              </dl>
              <a download={row.site.id + "-visibility.csv"} href={import.meta.env.MODE === "public-flight"
                ? import.meta.env.BASE_URL + "workstation/" + row.site.id + "-hours.csv"
                : "/api/polar/" + row.site.id + "/hours.csv"}>
                Download hourly data (CSV)
              </a>
            </>
          )}
        </section>
      </div>
      {row && (
        <section>
          <header>
            <h2>Sun and Earth above the local skyline</h2>
            <small>JPL Horizons · terrain-corrected elevation</small>
          </header>
          <label className="polar-time">
            Inspect hour · {when(hour)} UTC
            <input
              type="range"
              min={first}
              max={last - 1}
              value={hour}
              onChange={(event) => setHour(Number(event.target.value))}
            />
          </label>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart
              data={row.metrics.series}
              margin={{ top: 12, right: 25, left: 4, bottom: 10 }}
            >
              <XAxis
                dataKey="hour"
                tick={{ fill: "#acbdce" }}
                type="number"
                domain={[first, last - 1]}
                tickFormatter={(n) => when(n).slice(5, 10)}
              />
              <YAxis
                tick={{ fill: "#acbdce" }}
                tickFormatter={(v) => v + "°"}
              />
              <Tooltip
                labelFormatter={(n) => when(Number(n)) + " UTC"}
                formatter={(value) => display(Number(value)) + "°"}
              />
              {row.metrics.windows.map((window) => (
                <ReferenceArea
                  key={window.start}
                  x1={window.start}
                  x2={Math.min(last - 1, window.end)}
                  fill="#6cc9ae"
                  fillOpacity={0.17}
                />
              ))}
              <ReferenceLine y={0} stroke="#6c8494" strokeDasharray="5 4" />
              <ReferenceLine x={hour} stroke="#d9eaf8" strokeDasharray="3 3" />
              <Line
                dataKey="solar"
                name="Sun"
                stroke="#ffc479"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                dataKey="earth"
                name="Earth"
                stroke="#83cde8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
          <small>
            Amber Sun · blue Earth · shaded hours with both bodies visible.
            Elevations are relative to the modeled skyline.
          </small>
          <details>
            <summary>
              Joint visibility windows ({row.metrics.windows.length})
            </summary>
            <ul>
              {row.metrics.windows.map((window) => (
                <li key={window.start}>
                  {when(window.start)} to {when(window.end)} UTC ·{" "}
                  {window.end - window.start} h
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <section>
        <h2>Site comparison</h2>
        <p>
          Score = weighted mean of low-slope terrain, Sun visibility, and Earth
          visibility. Results depend on the selected dates and weights.
        </p>
        <div className="controls">
          <label>
            Slope limit (°)
            <input
              type="number"
              min="1"
              max="30"
              value={threshold}
              onChange={(e) =>
                setThreshold(Math.max(1, Math.min(30, Number(e.target.value))))
              }
            />
          </label>
          {["Terrain weight", "Sun weight", "Earth weight"].map((label, i) => (
            <label key={label}>
              {label}
              <input
                type="number"
                min="0"
                max="100"
                value={weights[i]}
                onChange={(e) =>
                  setWeights(
                    weights.map((value, index) =>
                      index === i
                        ? Math.min(100, Math.max(0, Number(e.target.value)))
                        : value,
                    ) as Weights,
                  )
                }
              />
            </label>
          ))}
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Site",
                  "Low slope",
                  "Sun visible",
                  "Earth visible",
                  "Both visible",
                  "Score / 100",
                  "First-place share",
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranked.map(({ site, metrics, score: rating }) => (
                <tr key={site.id}>
                  <th scope="row">{site.name}</th>
                  <td>{percent(metrics.flat)}</td>
                  <td>{percent(metrics.solar)}</td>
                  <td>{percent(metrics.earth)}</td>
                  <td>{percent(metrics.both)}</td>
                  <td>{display(rating)}</td>
                  <td>
                    {comparison
                      ? percent(
                          (comparison.wins.get(site.id) ?? 0) /
                            comparison.scenarios,
                        )
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>
          First-place share uses {comparison?.scenarios ?? 198} weight and slope
          combinations. Ties split credit.
        </small>
      </section>
      <section>
        <h2>Data and validation</h2>
        <p>
          {atlas.resolution_m} m LOLA analysis grid · {atlas.range_km} km
          horizon rays · observer height {atlas.observer_m} m · slope footprint
          radius {atlas.slope_radius_m / 1000} km.
        </p>
        {atlas.validation && (
          <p>
            The horizon surrogate check held out {atlas.validation.samples}{" "}
            bearings across the five sites. Mean absolute error was{" "}
            {display(atlas.validation.interpolation_mae)}° for linear
            interpolation and {display(atlas.validation.network_mae)}° for a
            small neural network. The planner uses the terrain skyline.
          </p>
        )}
        <p>
          Visibility measures body centers against a terrain skyline. It
          approximates geometric access for solar power and direct radio. The
          atlas is for research and education.
        </p>
        <p>
          <a href={atlas.sources.terrain}>NASA LOLA elevation product</a> ·{" "}
          <a href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</a> ·{" "}
          <a href={atlas.sources.coordinates}>NASA site coordinates</a> ·{" "}
          <a href="https://github.com/jaitak2121-spec/LunarLanding/blob/main/POLAR-STUDY.md">
            Study and reproduction steps
          </a>
        </p>
      </section>
    </div>
  );
}
