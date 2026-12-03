import { lazy, Suspense, useEffect, useState } from "react";
import { request, display, type Run } from "./data";
import { Button } from "./components/ui/button";
import type { MoonFrame, MoonTerrain } from "./MoonScene";
import {
  MoonConditions,
  type FixedControls,
  type InitialConditions,
  type MoonScenario,
} from "./MoonConditions";

export const MOON = "MoonLander3D-v1";
const MoonScene = lazy(() => import("./MoonScene"));
export type Flight = Omit<Run, "frames"> & {
  frames: MoonFrame[];
  config: Run["config"] & { initial?: InitialConditions | null; controls?: FixedControls; approach?: string };
};
export type MoonRuntime = {
  scene: (site: string | null) => Promise<MoonTerrain>;
  simulate: (config: MoonScenario["config"]) => Promise<Flight>;
  saved: () => Flight[];
};

export default function MoonLab({
  runs,
  online,
  publicRuntime,
}: {
  runs: Run[];
  online: boolean;
  publicRuntime?: MoonRuntime;
}) {
  const [terrain, setTerrain] = useState<MoonTerrain>();
  const [flight, setFlight] = useState<Flight>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState<string>();
  const [flightSeed, setSeed] = useState<number>();
  const [scenarioId, setScenarioId] = useState("");
  const [initial, setInitial] = useState<InitialConditions | null>(null);
  const [fixed, setFixed] = useState<FixedControls>();
  const [speed, setSpeed] = useState(1);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [budget, setBudget] = useState(196608);
  const [trainingSeed, setTrainingSeed] = useState(11);
  const [evalSeed, setEvalSeed] = useState(3000);
  const [count, setCount] = useState(20);
  const [browserReplays, setBrowserReplays] = useState(() => publicRuntime?.saved() ?? []);
  const [approach, setApproach] = useState("ppo-standard");
  const [comparison, setComparison] = useState<Flight[]>([]);
  const [runningSite, setRunningSite] = useState("");

  function loadTerrain(site: string | null) {
    return publicRuntime ? publicRuntime.scene(site) : request<MoonTerrain>(
      site ? "moon/scene?site=" + encodeURIComponent(site) : "moon/scene",
    );
  }

  useEffect(() => {
    let active = true;
    if (online) {
      loadTerrain(publicRuntime ? "connecting" : null)
        .then((data) => {
          if (active) {
            setTerrain(data);
            if (publicRuntime) {
              const standard = data.scenarios.find((item) => item.id === "ppo-standard");
              if (standard) useScenario(standard);
            }
          }
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    }
    return () => {
      active = false;
    };
  }, [online, publicRuntime]);

  const seed = flightSeed ?? (terrain?.site ? 1000 : terrain?.demo_seed ?? 3000);
  const frame = flight?.frames[index];
  const last = !!flight && index === flight.frames.length - 1;
  useEffect(() => {
    if (!playing || last || !flight) return;
    const timeout = setTimeout(
      () => setIndex((i) => i + 1),
      1000 / (flight.fps ?? 20) / speed,
    );
    return () => clearTimeout(timeout);
  }, [index, last, playing, flight, speed]);

  const model = selected ?? (terrain?.site ? "fixed" : terrain?.published ? "published" : "");
  const records = runs.filter((r) => r.environment === MOON);
  const checkpoints = records.filter((r) => r.checkpoint);
  const replays = publicRuntime ? browserReplays : records.filter((r) => r.kind === "simulation");
  const training = records.find((r) => r.kind === "training");
  const activeJob = runs.some((r) => r.status === "running");
  const evaluations = records.filter((r) => r.kind === "evaluation");
  async function act(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }
  function play(record: Flight) {
    setFlight(record);
    setIndex(0);
    setPlaying(true);
  }
  const controls = fixed ?? terrain?.control_defaults;
  function fly(config: MoonScenario["config"]) {
    void act(async () => {
      const input = { ...config, site: terrain?.site ?? null };
      const record = publicRuntime
        ? await publicRuntime.simulate(input)
        : await request<Flight>("moon/simulate", input);
      if (publicRuntime) setBrowserReplays(publicRuntime.saved());
      play(record);
    });
  }
  function useScenario(scenario: MoonScenario) {
    setScenarioId(scenario.id);
    select(scenario.config.model ?? "");
    setSeed(scenario.config.seed);
    setInitial(scenario.config.initial);
    setFixed(scenario.config.controls);
  }
  function flyPreset(id: string) {
    const preset = terrain?.scenarios.find((item) => item.id === id);
    if (preset) {
      useScenario(preset);
      fly(preset.config);
    }
  }

  function restorePublicFlight(record: Flight, next: MoonTerrain) {
    setTerrain(next);
    select(record.config.model);
    setSeed(record.config.seed);
    setInitial(record.config.initial ?? null);
    setFixed(record.config.controls);
    setScenarioId(record.config.approach ?? "");
    if (record.config.approach) setApproach(record.config.approach);
    play(record);
  }

  function flyPpo(allSites: boolean) {
    if (!terrain || !publicRuntime) return;
    const sites = allSites ? terrain.sites : terrain.sites.filter((item) => item.id === terrain.site);
    void act(async () => {
      if (allSites) setComparison([]);
      try {
        for (const [i, site] of sites.entries()) {
          setRunningSite(site.name);
          const next = await publicRuntime.scene(site.id);
          const preset = next.scenarios.find((item) => item.id === approach);
          if (!preset) throw Error("This terrain is missing the selected PPO starting conditions.");
          const record = await publicRuntime.simulate({ ...preset.config, site: site.id, approach });
          setBrowserReplays(publicRuntime.saved());
          if (allSites) setComparison((previous) => [...previous, record]);
          if (i === 0) restorePublicFlight(record, next);
        }
      } finally {
        setRunningSite("");
      }
    });
  }

  function changeSite(site: string | null) {
    void act(async () => {
      const next = await loadTerrain(site);
      setTerrain(next);
      setFlight(undefined);
      setPlaying(false);
      setIndex(0);
      setScenarioId("");
      select(undefined);
      setSeed(undefined);
      setInitial(site ? next.scenarios[0].config.initial : null);
      setFixed(undefined);
      const preset = publicRuntime && next.scenarios.find((item) => item.id === approach);
      if (preset) useScenario(preset);
    });
  }

  const crash = last && flight?.outcome === "Crash landing";
  const terminalContact = last ? flight?.contact : null;
  const site = terrain?.sites.find((item) => item.id === terrain.site);

  return (
    <>
      <p>
        Choose a landing site and fly under lunar gravity. MuJoCo computes
        contact between the lander and the terrain.
      </p>
      {error && <p role="alert">{error}</p>}
      <section>
        <header>
          <h2>{site?.name ?? "Lunar test range"}</h2>
          <small>{MOON}</small>
        </header>
        {publicRuntime && (
          <div className="controls">
            <label>
              PPO approach
              <select value={approach} disabled={busy || !terrain}
                onChange={(event) => setApproach(event.target.value)}>
                <option value="ppo-standard">Standard approach</option>
                <option value="ppo-fast">Crash trial · fast, tilted approach</option>
              </select>
            </label>
            <Button disabled={busy || !terrain} onClick={() => flyPpo(false)}>Fly PPO here</Button>
            <Button disabled={busy || !terrain} onClick={() => flyPpo(true)}>Fly PPO at all 5 sites</Button>
            {runningSite && <span role="status">Simulating {runningSite}…</span>}
          </div>
        )}
        <div className="controls">
          <label>
            Landing site
            <select
              value={terrain?.site ?? ""}
              disabled={!terrain || busy}
              onChange={(event) => changeSite(event.target.value || null)}
            >
              {!publicRuntime && <option value="">Procedural test range</option>}
              {terrain?.sites.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          {site && (
            <>
              <Button disabled={busy || !online} onClick={() => flyPreset("landing")}>Fly soft landing</Button>
              <Button disabled={busy || !online} onClick={() => flyPreset("crash")}>Show crash landing</Button>
            </>
          )}
        </div>
        {site && (
          <p className="moon-site-source">
            {Math.abs(site.lat)}° S · {Math.abs(site.lon)}° {site.lon < 0 ? "W" : "E"} reference · target slope {site.slope_deg}°
            {site.target_offset_m > 0 && ` · target ${site.target_offset_m.toLocaleString()} m from reference`}
            {" · "}<a href="https://pgda.gsfc.nasa.gov/products/90">NASA LRO/LOLA</a> 80 m elevation samples.
            {" "}The flight area interpolates between samples. Smaller hazards are unresolved.
          </p>
        )}
        {terrain && (
          <Suspense fallback={<p>Loading 3D renderer…</p>}>
            <MoonScene
              terrain={terrain}
              frame={frame}
              impact={crash ? terminalContact?.point : undefined}
              outcome={last ? flight?.outcome : undefined}
            />
          </Suspense>
        )}
        {comparison.length > 0 && (
          <div className="controls" role="group" aria-label="Five-site PPO replays">
            {comparison.map((record) => (
              <Button key={record.id} disabled={busy} aria-pressed={flight?.id === record.id}
                onClick={() => void act(async () =>
                  restorePublicFlight(record, await loadTerrain(record.config.site!)))}>
                Replay {terrain?.sites.find((item) => item.id === record.config.site)?.name} · {record.outcome}
              </Button>
            ))}
          </div>
        )}
        <div className="controls">
          <label>
            Scenario preset
            <select
              value={scenarioId}
              disabled={!terrain || busy}
              onChange={(event) => {
                const preset = terrain?.scenarios.find(
                  (item) => item.id === event.target.value,
                );
                if (preset) useScenario(preset);
              }}
            >
              <option value="" disabled>
                Choose a flight case
              </option>
              {terrain?.scenarios?.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.outcome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Flight policy
            <select
              value={model}
              onChange={(event) => {
                select(event.target.value);
                setScenarioId("");
              }}
            >
              {terrain?.published && (
                <option value="published">Published 3D PPO</option>
              )}
              {!publicRuntime && <option value="">Random baseline</option>}
              <option value="fixed">Fixed controls</option>
              {checkpoints.map((record) => (
                <option key={record.id} value={record.id}>
                  PPO · {record.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {!publicRuntime && <label>
            Flight seed
            <input
              value={seed}
              min="0"
              type="number"
              onChange={(e) => {
                setSeed(Number(e.target.value));
                setScenarioId("");
              }}
            />
          </label>}
          <Button
            disabled={!online || !controls || busy}
            onClick={() =>
              controls && fly({ seed, model: model || null, initial, controls })
            }
          >
            Fly 3D episode
          </Button>
          {!site && <Button
            disabled={!online || !terrain || busy}
            onClick={() => flyPreset("crash")}
          >
            Show crash landing
          </Button>}
          <label>
            Saved 3D replay
            <select
              value={flight?.id ?? ""}
              disabled={busy || !terrain}
              onChange={(e) => {
                const record = replays.find((r) => r.id === e.target.value);
                if (record)
                  void act(async () => {
                    const savedSite = record.config.site ?? null;
                    const [next, frames] = await Promise.all([
                      savedSite === terrain?.site ? terrain : loadTerrain(savedSite),
                      publicRuntime
                        ? Promise.resolve(browserReplays.find((item) => item.id === record.id)!.frames)
                        : request<MoonFrame[]>("moon/replay/" + record.id),
                    ]);
                    if (publicRuntime && next) {
                      restorePublicFlight({ ...record, frames }, next);
                      return;
                    }
                    if (next !== terrain) {
                      setTerrain(next);
                      setScenarioId("");
                    }
                    play({ ...record, frames });
                  });
              }}
            >
              <option value="">Select episode</option>
              {replays.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.outcome} · {terrain?.sites.find((item) => item.id === r.config.site)?.name ?? "Test range"} · {r.algorithm}
                  {!publicRuntime && ` · seed ${r.config.seed}`} · {r.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {terrain && controls && (
          <MoonConditions
            initial={initial}
            defaults={terrain.initial_defaults}
            changeInitial={(value) => {
              setInitial(value);
              setScenarioId("");
            }}
            fixed={model === "fixed" ? controls : null}
            changeFixed={(value) => {
              setFixed(value);
              setScenarioId("");
            }}
          />
        )}
        <div className="controls">
          <Button
            disabled={!flight}
            onClick={() => {
              if (last) setIndex(0);
              setPlaying(last || !playing);
            }}
          >
            {last
              ? "Replay 3D flight"
              : playing
                ? "Pause 3D flight"
                : "Play 3D flight"}
          </Button>
          <label>
            Playback speed
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 2, 4].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
          </label>
          <label className="moon-timeline">
            3D flight timeline
            <input
              type="range"
              min="0"
              max={(flight?.frames.length ?? 1) - 1}
              value={index}
              disabled={!flight}
              onChange={(e) => {
                setPlaying(false);
                setIndex(Number(e.target.value));
              }}
            />
          </label>
        </div>
        <div className="metrics moon-metrics">
          {[
            [
              "State",
              last
                ? flight?.outcome
                : frame
                  ? playing
                    ? "Playing"
                    : "Paused"
                  : "Ready",
            ],
            ["Step", frame?.step],
            [site ? "Height from target datum (m)" : "Height (m)", frame?.position[2]],
            [
              "Horizontal offset (m)",
              frame && Math.hypot(...frame.position.slice(0, 2)),
            ],
            ["Vertical speed (m/s)", frame?.velocity[2]],
            ["Return (points)", frame?.reward],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>
                {typeof value === "number" ? display(value) : (value ?? "—")}
              </strong>
            </div>
          ))}
        </div>
        {last && flight?.outcome === "Out of bounds" && (
          <p role="status">
            The lander left the test range before touching down.
          </p>
        )}
        {last && flight?.outcome === "Unstable attitude" && (
          <p role="status">
            The lander tilted more than 60° before touching down.
          </p>
        )}
        {last && flight?.outcome === "Time limit" && (
          <p role="status">
            The lander stayed airborne through the 200-step limit.
          </p>
        )}
        {terminalContact?.reason && (
          <p role="status" className={crash ? "moon-impact" : undefined}>
            {terminalContact.reason} Contact speed was{" "}
            {display(terminalContact.horizontal_speed)} m/s horizontally and{" "}
            {display(Math.abs(terminalContact.vertical_speed))} m/s vertically.
          </p>
        )}
      </section>
      {!publicRuntime && <><section>
        <h2>Train the 3D policy</h2>
        {terrain?.published && (
          <p>
            Published PPO · {display(terrain.published.steps)} interactions ·
            training seed {terrain.published.config.seed}
          </p>
        )}
        <div className="controls">
          <label>
            Training seed
            <input
              type="number"
              min="0"
              value={trainingSeed}
              onChange={(e) => setTrainingSeed(Number(e.target.value))}
            />
          </label>
          <label>
            Interaction budget
            <input
              type="number"
              min="256"
              step="256"
              max="1048576"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </label>
          <Button
            disabled={!online || activeJob || busy}
            onClick={() =>
              void act(async () => {
                await request("moon/train", {
                  seed: trainingSeed,
                  steps: budget,
                });
              })
            }
          >
            Train 3D PPO
          </Button>
          <Button
            disabled={!online || training?.status !== "running" || busy}
            onClick={() =>
              void act(async () => {
                await request("stop", {});
              })
            }
          >
            Stop 3D training
          </Button>
        </div>
        {training && (
          <p role="status">
            {training.status} · {display(training.steps)} of{" "}
            {display(training.config.steps)} interactions{" "}
            {training.error && "· " + training.error}
          </p>
        )}
      </section>
      <section>
        <h2>Evaluate on a seed range</h2>
        <p>
          Evaluates PPO or random actions on standard seeded starts. Use the
          same seed range to compare policies.
        </p>
        <div className="controls">
          <label>
            First evaluation seed
            <input
              type="number"
              min="0"
              value={evalSeed}
              onChange={(e) => setEvalSeed(Number(e.target.value))}
            />
          </label>
          <label>
            Evaluation episodes
            <input
              type="number"
              min="1"
              max="100"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <Button
            disabled={!online || busy || model === "fixed"}
            onClick={() =>
              void act(async () => {
                await request("moon/evaluate", {
                  seed: evalSeed,
                  count,
                  model: model || null,
                });
              })
            }
          >
            Evaluate 3D policy
          </Button>
        </div>
        {evaluations.length > 0 && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["Policy", "Seeds", "Landings", "Mean return"].map(
                    (label) => (
                      <th key={label}>{label}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {evaluations.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.config.model === "published"
                        ? "Published 3D PPO"
                        : r.config.model
                          ? "PPO · " + r.config.model.slice(0, 8)
                          : "Random"}
                    </td>
                    <td>
                      {r.config.seed}–
                      {r.config.seed + (r.config.count ?? 1) - 1}
                    </td>
                    <td>
                      {r.landings}/{r.config.count}
                    </td>
                    <td>{display(r.mean)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>}
    </>
  );
}
