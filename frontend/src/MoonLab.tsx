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
type Flight = Omit<Run, "frames"> & { frames: MoonFrame[] };

export default function MoonLab({
  runs,
  online,
}: {
  runs: Run[];
  online: boolean;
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

  useEffect(() => {
    let active = true;
    if (online) {
      request<MoonTerrain>("moon/scene")
        .then((data) => {
          if (active) setTerrain(data);
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    }
    return () => {
      active = false;
    };
  }, [online]);

  const seed = flightSeed ?? terrain?.demo_seed ?? 3000;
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

  const model = selected ?? (terrain?.published ? "published" : "");
  const records = runs.filter((r) => r.environment === MOON);
  const checkpoints = records.filter((r) => r.checkpoint);
  const replays = records.filter((r) => r.kind === "simulation");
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
    void act(async () => play(await request("moon/simulate", config)));
  }
  function useScenario(scenario: MoonScenario) {
    setScenarioId(scenario.id);
    select(scenario.config.model ?? "");
    setSeed(scenario.config.seed);
    setInitial(scenario.config.initial);
    setFixed(scenario.config.controls);
  }

  const crash = last && flight?.outcome === "Crash landing";
  const terminalContact = last ? flight?.contact : null;

  return (
    <>
      <p>
        Fly over a cratered test site. The lander moves along three axes and
        rotates freely under lunar gravity. MuJoCo computes contact with the
        terrain.
      </p>
      {error && <p role="alert">{error}</p>}
      <section>
        <header>
          <h2>Lunar test range</h2>
          <small>{MOON}</small>
        </header>
        {terrain && (
          <Suspense fallback={<p>Loading 3D renderer…</p>}>
            <MoonScene
              terrain={terrain}
              frame={frame}
              impact={crash ? terminalContact?.point : undefined}
            />
          </Suspense>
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
              <option value="">Random baseline</option>
              <option value="fixed">Fixed controls</option>
              {checkpoints.map((record) => (
                <option key={record.id} value={record.id}>
                  PPO · {record.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <label>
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
          </label>
          <Button
            disabled={!online || !controls || busy}
            onClick={() =>
              controls && fly({ seed, model: model || null, initial, controls })
            }
          >
            Fly 3D episode
          </Button>
          <Button
            disabled={!online || !terrain || busy}
            onClick={() => {
              const preset = terrain?.scenarios.find(
                (item) => item.id === "crash",
              );
              if (preset) {
                useScenario(preset);
                fly(preset.config);
              }
            }}
          >
            Show crash landing
          </Button>
          <label>
            Saved 3D replay
            <select
              value={flight?.id ?? ""}
              disabled={busy}
              onChange={(e) => {
                const record = replays.find((r) => r.id === e.target.value);
                if (record)
                  void act(async () =>
                    play({
                      ...record,
                      frames: await request("moon/replay/" + record.id),
                    }),
                  );
              }}
            >
              <option value="">Select episode</option>
              {replays.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.outcome} · seed {r.config.seed} · {r.id.slice(0, 8)}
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
            ["Height (m)", frame?.position[2]],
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
      <section>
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
    </>
  );
}
