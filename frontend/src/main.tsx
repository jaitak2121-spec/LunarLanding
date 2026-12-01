import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Orbit,
  Moon,
  Map,
  LayoutDashboard,
  ScanLine,
  Activity,
  ChartColumn,
  Boxes,
  BookOpen,
  GraduationCap,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  ErrorBar,
  Legend,
} from "recharts";
import { request, display, type Run, type Frame } from "./data";
import { Showcase, ReplayOptions } from "./Showcase";
import EpisodeViewport from "./EpisodeViewport";
import { EpisodeLesson } from "./EpisodeLesson";
import { Comparison } from "./Comparison";
import { Button } from "./components/ui/button";
import { TrainingDetails } from "./TrainingDetails";
import "./style.css";

import MoonLab, { MOON } from "./MoonLab";
import PolarPlanner from "./PolarPlanner";

const episodeEndText = {
  settled: "The lander came to rest.",
  terrain_impact: "The lander’s hull hit the terrain.",
  range_exit: "The lander crossed the edge of the test range.",
  step_limit: "The episode reached its step limit before landing.",
};

const pages = [
  "Dashboard",
  "Simulation laboratory",
  "Training laboratory",
  "Experiment comparison",
  "Model library",
  "Research center",
  "Learning center",
  "3D Moon laboratory",
  "South Pole planner",
];
const icons = [
  LayoutDashboard,
  ScanLine,
  Activity,
  ChartColumn,
  Boxes,
  BookOpen,
  GraduationCap,
  Moon,
  Map,
];
const glossary: Record<string, string> = {
  Agent:
    "The action chooser. The random baseline samples one of four actions each step.",
  Environment: "Gymnasium advances the Box2D world one step after each action.",
  Observation:
    "Eight numbers describe position, velocity, angle, angular velocity and the two leg contacts.",
  Action:
    "Coast, fire the left engine, fire the main engine, or fire the right engine.",
  Reward:
    "The benchmark scores changes in motion and position, engine use, leg contact and the final outcome.",
  Episode:
    "The trajectory from reset until landing, failure or the step limit.",
  Policy:
    "A rule for choosing an action from an observation. PPO learns this rule from experience.",
  Exploration:
    "Sampling actions during training helps the policy encounter different outcomes.",
  Exploitation:
    "Choosing the most probable learned action uses what the policy has learned.",
  "Training versus evaluation":
    "Training changes the weights. Evaluation freezes them and measures returns on specified seeds.",
  Generalization:
    "Repeat the evaluation on previously unused seeds to probe performance across initial states.",
  Limitations:
    "This two-dimensional educational environment simplifies terrain, fuel and vehicle dynamics.",
};
export function Metrics({ items }: { items: [string, string | number][] }) {
  return (
    <div className="metrics">
      {items.map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
function History({ runs }: { runs: Run[] }) {
  return runs.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {["Experiment", "Policy", "Seed", "Status", "Recorded"].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id}>
              <td>
                {r.kind} · {r.id.slice(0, 8)}
              </td>
              <td>{r.algorithm}</td>
              <td>{r.config.seed}</td>
              <td>
                {r.status}
                {r.status === "unreadable" && " · " + r.error}
              </td>
              <td>{r.created ? new Date(r.created).toLocaleString() : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>No experiments recorded. Run a simulation to create the first record.</p>
  );
}
function App() {
  const [page, P] = useState(() => {
      const lab =
        typeof location === "undefined"
          ? ""
          : new URLSearchParams(location.search).get("lab");
      if (lab === "moon") return pages.indexOf("3D Moon laboratory");
      if (lab === "polar") return pages.indexOf("South Pole planner");
      if (lab === "simulation") return pages.indexOf("Simulation laboratory");
      return 0;
    }),
    [runs, R] = useState<Run[]>([]),
    [err, E] = useState(""),
    [online, O] = useState(false),
    [busy, B] = useState(false);
  const [seed, S] = useState(42),
    [model, M] = useState(""),
    [steps, T] = useState(8192),
    [count, C] = useState(5);
  const [current, U] = useState<Run>(),
    [frames, F] = useState<Frame[]>([]),
    [index, I] = useState(0),
    [playing, A] = useState(false),
    [speed, V] = useState(1),
    [term, G] = useState("Agent");
  const [examples, setExamples] = useState<Run[]>([]);
  const [showcaseError, setShowcaseError] = useState("");
  useEffect(() => {
    if (!online) return;
    let current = true;
    request<Run[]>("showcase")
      .then((data) => {
        if (current) {
          setExamples(data);
          setShowcaseError("");
        }
      })
      .catch((error) => {
        if (current) setShowcaseError(String(error));
      });
    return () => {
      current = false;
    };
  }, [online]);
  const liveSocket = useRef<WebSocket | null>(null);
  const [live, setLive] = useState(false);
  useEffect(
    () => () => {
      liveSocket.current?.close();
    },
    [],
  );
  useEffect(() => {
    let closed = false,
      ws: WebSocket,
      timer: ReturnType<typeof setTimeout>;
    function connect() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/updates",
      );
      ws.onmessage = (e) => {
        if (!closed) {
          R(JSON.parse(e.data));
          O(true);
        }
      };
      ws.onclose = () => {
        if (!closed) {
          O(false);
          timer = setTimeout(connect, 2000);
        }
      };
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws.close();
    };
  }, []);
  useEffect(() => {
    if (!live || !playing || !frames.length) return;
    const timer = setTimeout(() => {
      if (liveSocket.current?.readyState === WebSocket.OPEN)
        liveSocket.current.send("next");
    }, 80 / speed);
    return () => clearTimeout(timer);
  }, [index, playing, frames.length, speed, live]);

  const replayIndex = useRef(0);
  useEffect(() => {
    replayIndex.current = index;
  }, [index]);
  useEffect(() => {
    if (live || !playing || !frames.length) return;
    let position = replayIndex.current;
    const origin = frames[position].step;
    const started = performance.now();
    const stepRate = ((current?.fps ?? 50) * speed) / 1000;
    let animation: number;
    function playbackFrame(now: number) {
      // Advance by recorded time. A slow renderer can skip a visual frame
      // without extending the episode or hiding its final recorded outcome.
      const step = origin + (now - started) * stepRate;
      let next = position;
      while (next + 1 < frames.length && frames[next + 1].step <= step) next++;
      if (next !== position) {
        position = next;
        replayIndex.current = next;
        I(next);
      }
      if (position === frames.length - 1) A(false);
      else animation = requestAnimationFrame(playbackFrame);
    }
    animation = requestAnimationFrame(playbackFrame);
    return () => cancelAnimationFrame(animation);
  }, [playing, frames, speed, current?.fps, live]);
  async function act(fn: () => Promise<void>) {
    B(true);
    E("");
    try {
      await fn();
      R(await request("runs"));
    } catch (e) {
      E(String(e));
    } finally {
      B(false);
    }
  }
  const planar = runs.filter((r) => r.environment !== MOON);
  const models = planar.filter((r) => r.checkpoint),
    trainings = planar.filter((r) => r.kind === "training"),
    evaluations = planar.filter((r) => r.kind === "evaluation"),
    replays = planar.filter((r) => r.kind === "simulation");
  const [trainingId, selectTraining] = useState("");
  const train = trainings.find((r) => r.id === trainingId) ?? trainings[0],
    frame = frames[index],
    cfg = { seed, model: model || null };
  const active = runs.some((r) => r.status === "running");
  const setup = (
    <>
      <label>
        Policy
        <select value={model} onChange={(e) => M(e.target.value)}>
          <option value="">Random baseline</option>
          {models.map((r) => (
            <option key={r.id} value={r.id}>
              PPO · {r.id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Seed
        <input
          type="number"
          min="0"
          value={seed}
          onChange={(e) => S(Number(e.target.value))}
        />
      </label>
    </>
  );
  function load(run: Run, data: Frame[]) {
    U(run);
    F(data);
    I(0);
    A(true);
  }
  function playRecording(run: Run) {
    endLive();
    A(false);
    void act(async () => {
      const source = examples.some((r) => r.id === run.id)
        ? "showcase"
        : "replay";
      load(run, await request<Frame[]>(source + "/" + run.id));
      P(1);
    });
  }
  function endLive() {
    const ws = liveSocket.current;
    liveSocket.current = null;
    ws?.close();
    setLive(false);
  }
  function simulate(selectedModel = model) {
    endLive();
    E("");
    F([]);
    I(0);
    U(undefined);
    A(true);
    setLive(true);
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/api/live",
    );
    liveSocket.current = ws;
    ws.onopen = () =>
      ws.send(JSON.stringify({ seed, model: selectedModel || null }));
    ws.onmessage = (e) => {
      if (liveSocket.current !== ws) return;
      const message = JSON.parse(e.data);
      if (message.frame) {
        F((list) => [...list, message.frame]);
        I((i) => (message.frame.step === 0 ? 0 : i + 1));
      }
      if (message.completed) {
        U(message.completed);
        A(false);
        endLive();
      }
      if (message.error) {
        E(message.error);
        A(false);
        endLive();
      }
    };
    ws.onclose = () => {
      if (liveSocket.current === ws) {
        E("Simulation disconnected. Run the episode again.");
        endLive();
        A(false);
      }
    };
  }
  const finished = current && !live && index === frames.length - 1;
  const endReason =
    finished &&
    (current.end_reason ??
      (current.outcome === "Landed"
        ? "settled"
        : current.outcome === "Time limit"
          ? "step_limit"
          : null));
  const atRangeEdge = frame && Math.abs(frame.observation[0]) >= 1;
  const landingReplay = examples.find(
    (example) => example.outcome === "Landed",
  );
  const playback = (
    <section>
      <header>
        <h2>Simulation viewport</h2>
        <small>LunarLander-v3</small>
      </header>
      <EpisodeViewport first={frames[0]} frame={frame} />
      {finished && (
        <p
          className={
            current.outcome === "Landed" ? "episode-end landed" : "episode-end"
          }
          role="status"
        >
          <strong>{current.outcome}</strong>{" "}
          {endReason
            ? episodeEndText[endReason]
            : atRangeEdge
              ? "The final recorded frame is at or beyond the edge of the test range."
              : "This recording ended without a successful landing."}
        </p>
      )}
      <div className="controls">
        <Button disabled={busy || !online} onClick={() => simulate()}>
          Run simulation
        </Button>
        {landingReplay && page === 1 && (
          <Button disabled={busy} onClick={() => playRecording(landingReplay)}>
            Watch successful landing
          </Button>
        )}
        <Button
          disabled={!frame}
          onClick={() => {
            if (!live && index === frames.length - 1) I(0);
            A(!playing);
          }}
        >
          {playing
            ? "Pause"
            : !live && index === frames.length - 1
              ? "Replay"
              : "Play"}
        </Button>
        <Button
          disabled={!frame}
          onClick={() => {
            if (live) {
              endLive();
              F([]);
            }
            I(0);
            A(false);
          }}
        >
          Reset
        </Button>
        <label>
          Speed
          <select value={speed} onChange={(e) => V(+e.target.value)}>
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <Metrics
        items={[
          ["Step", frame?.step ?? "—"],
          ["Return", display(frame?.reward)],
          [
            "Simulated seconds",
            display(frame && frame.step / (current?.fps ?? 50)),
          ],
          [
            "State",
            frame
              ? !live && index === frames.length - 1
                ? (current?.outcome ?? "Ended")
                : playing
                  ? live
                    ? "Live"
                    : "Playing"
                  : "Paused"
              : "Idle",
          ],
        ]}
      />
    </section>
  );
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <Orbit aria-hidden="true" /> LunarLand <b>AI</b>
        </div>
        <small>Research workstation</small>
        <nav aria-label="Laboratory pages">
          {pages.map((name, i) => {
            const Icon = icons[i];
            return (
              <Button
                key={name}
                aria-current={i === page ? "page" : undefined}
                onClick={() => P(i)}
              >
                <Icon aria-hidden="true" size={17} />
                {name}
              </Button>
            );
          })}
        </nav>
        <footer>Educational physics simulation</footer>
      </aside>
      <main>
        <div className="top">
          <span>Mission workspace</span>
          <span role="status" className={online ? "ok" : "warn"}>
            {online
              ? "● Backend connected"
              : "○ Reconnecting · check that the backend is running"}
          </span>
        </div>
        <h1>{pages[page]}</h1>
        {err && <p role="alert">{err}</p>}
        {busy && <p role="status">Processing request…</p>}
        {page === 0 && (
          <>
            <p>
              Study how a policy learns to land in a two-dimensional lunar
              environment. These simulated observations describe an educational
              approximation of landing conditions.{" "}
              <a href="https://github.com/jaitak2121-spec/LunarLanding#readme">
                Project documentation
              </a>
            </p>
            <Metrics
              items={[
                [
                  "Training episodes",
                  online
                    ? trainings.reduce(
                        (n, r) => n + (r.episodes?.length ?? 0),
                        0,
                      )
                    : "—",
                ],
                ["Saved models", online ? models.length : "—"],
                ["Training", online ? (active ? "Running" : "Idle") : "—"],
                ["Latest evaluation mean", display(evaluations[0]?.mean)],
              ]}
            />
            <section>
              <header>
                <h2>3D Moon laboratory</h2>
                <Button onClick={() => P(7)}>Open 3D Moon laboratory</Button>
              </header>
              <p>
                Fly a learned policy on a six-degree-of-freedom MuJoCo test
                range.
              </p>
            </section>
            <Showcase
              examples={examples}
              play={playRecording}
              busy={busy}
              error={showcaseError}
            />
            {playback}
            <section>
              <header>
                <h2>Recent experiments</h2>
                <Button onClick={() => P(5)}>Research notes</Button>
              </header>
              <History runs={runs.slice(0, 5)} />
            </section>
          </>
        )}
        {page === 1 && (
          <>
            <div className="controls">
              {setup}
              <label>
                Saved replay
                <select
                  value={current?.id ?? ""}
                  onChange={(e) => {
                    const r = [...examples, ...replays].find(
                      (r) => r.id === e.target.value,
                    );
                    if (r) playRecording(r);
                  }}
                >
                  <option value="">Select episode</option>
                  <ReplayOptions local={replays} examples={examples} />
                </select>
              </label>
            </div>
            {playback}
            <section>
              <h2>Simulated observations</h2>
              <Metrics
                items={[
                  "Horizontal position",
                  "Vertical position",
                  "Horizontal velocity",
                  "Vertical velocity",
                  "Angle",
                  "Angular velocity",
                  "Left contact",
                  "Right contact",
                ].map((v, i) => [v, display(frame?.observation[i])])}
              />
            </section>
          </>
        )}
        {page === 2 && (
          <>
            <section>
              <h2>PPO training</h2>
              <div className="controls">
                <label>
                  Training seed
                  <input
                    type="number"
                    value={seed}
                    onChange={(e) => S(+e.target.value)}
                  />
                </label>
                <label>
                  Interaction budget
                  <input
                    type="number"
                    step="256"
                    value={steps}
                    onChange={(e) => T(+e.target.value)}
                  />
                </label>
                <Button
                  disabled={active || busy || !online}
                  onClick={() =>
                    act(async () => {
                      const result = await request<{ id: string }>("train", {
                        seed,
                        steps,
                      });
                      selectTraining(result.id);
                    })
                  }
                >
                  Start training
                </Button>
                <Button
                  disabled={!active || train?.status !== "running"}
                  onClick={() =>
                    act(async () => {
                      await request("stop", {});
                    })
                  }
                >
                  Stop job
                </Button>
              </div>
              {train && (
                <>
                  <progress
                    aria-label="Training interactions"
                    value={train.steps}
                    max={train.config.steps}
                  />
                  <Metrics
                    items={[
                      ["Interactions", display(train.steps)],
                      ["Elapsed seconds", display(train.seconds)],
                      ["Job status", train.status],
                    ]}
                  />
                  {train.error && <p>{train.error}</p>}
                </>
              )}
            </section>
            <section>
              <h2>Training episode return</h2>
              <label>
                Training run
                <select
                  value={train?.id ?? ""}
                  onChange={(e) => selectTraining(e.target.value)}
                >
                  {trainings.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id.slice(0, 8)} · seed {r.config.seed} · {r.status}
                    </option>
                  ))}
                </select>
              </label>
              {train?.episodes?.length ? (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart
                    data={train.episodes.map((r, i, a) => ({
                      ...r,
                      average:
                        a
                          .slice(Math.max(0, i - 9), i + 1)
                          .reduce((n, x) => n + x.reward, 0) /
                        Math.min(i + 1, 10),
                    }))}
                  >
                    <CartesianGrid stroke="#243444" />
                    <XAxis
                      dataKey="step"
                      type="number"
                      domain={[0, "dataMax"]}
                      name="Environment steps"
                    />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line dataKey="reward" stroke="#718dc2" dot={false} />
                    <Line
                      dataKey="average"
                      name="10-episode mean"
                      stroke="#68d8d6"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p>Completed training episodes appear here.</p>
              )}
              <small>
                Environment interactions × return (points) · SB3 Monitor
              </small>
            </section>
            <section>
              <h2>Training history</h2>
              <History runs={trainings} />
            </section>
            {train && <TrainingDetails run={train} runs={runs} />}
          </>
        )}
        {page === 3 && (
          <>
            <section>
              <h2>Independent evaluation</h2>
              <div className="controls">
                {setup}
                <label>
                  Episodes
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={count}
                    onChange={(e) => C(+e.target.value)}
                  />
                </label>
                <Button
                  disabled={busy || !online}
                  onClick={() =>
                    act(async () => {
                      await request("evaluate", { ...cfg, count });
                    })
                  }
                >
                  Evaluate policy
                </Button>
              </div>
              <p>
                Use the same starting seed and episode count for paired
                comparisons.
              </p>
            </section>
            <section>
              <h2>Evaluation returns</h2>
              {evaluations.length ? (
                <>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart
                      data={evaluations.map((r) => ({
                        name: r.algorithm + " " + r.id.slice(0, 4),
                        mean: r.mean,
                        sd: r.sd,
                      }))}
                    >
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Bar
                        dataKey="mean"
                        name="Mean return (points)"
                        fill="#64cdc8"
                      >
                        <ErrorBar dataKey="sd" direction="y" stroke="#e4edf7" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <small>
                    Evaluation run × mean return (points). Whiskers show one
                    sample standard deviation for runs with at least two
                    episodes. Source: saved evaluations.
                  </small>
                  {evaluations.map((r) => (
                    <details key={r.id}>
                      <summary>
                        {r.algorithm} · {r.id.slice(0, 8)} · mean{" "}
                        {display(r.mean)} · SD {display(r.sd)} ·{" "}
                        {r.scores?.length} episodes
                      </summary>
                      {r.mean_ci95 && (
                        <p>
                          95% bootstrap interval for this policy’s mean across
                          evaluation seeds:{" "}
                          {r.mean_ci95.map(display).join(" to ")} points
                        </p>
                      )}
                      <p>Per-seed returns (points)</p>
                      {r.scores?.map((v, i) => (
                        <span className="value" key={i}>
                          {r.config.seed + i} → {display(v)}{" "}
                        </span>
                      ))}
                    </details>
                  ))}
                </>
              ) : (
                <p>
                  Evaluate a random baseline or a saved checkpoint to compare
                  returns.
                </p>
              )}
            </section>
          </>
        )}
        {page === 3 && <Comparison runs={planar} />}
        {page === 4 && (
          <section>
            <h2>Saved checkpoints</h2>
            {!models.length && (
              <p>
                Complete a PPO training job to save its validated checkpoint
                here.
              </p>
            )}
            {models.map((r) => (
              <article key={r.id}>
                <h3>PPO · {r.id.slice(0, 8)}</h3>
                <p>
                  {new Date(r.created).toLocaleString()} · {display(r.bytes)}{" "}
                  bytes · {display(r.seconds)} seconds · seed {r.config.seed} ·{" "}
                  {r.steps} of {r.config.steps} budgeted interactions
                </p>
                <p>
                  Evaluation mean{" "}
                  {display(
                    evaluations.find((x) => x.config.model === r.id)?.mean,
                  )}
                </p>
                <details>
                  <summary>
                    Checkpoint, training configuration and software versions
                  </summary>
                  <pre>
                    {r.checkpoint}
                    {"\n"}
                    {JSON.stringify(
                      { configuration: r.config, versions: r.versions },
                      null,
                      2,
                    )}
                  </pre>
                </details>
                <Button
                  onClick={() => {
                    M(r.id);
                    P(1);
                    simulate(r.id);
                  }}
                >
                  Run simulation
                </Button>{" "}
                <Button
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this checkpoint? Experiment records are retained.",
                      )
                    )
                      act(async () => {
                        await request("models/" + r.id, undefined, "DELETE");
                        if (model === r.id) M("");
                      });
                  }}
                >
                  Delete model
                </Button>
              </article>
            ))}
          </section>
        )}
        {page === 5 && (
          <>
            <section>
              <h2>Measuring policy improvement</h2>
              <p>
                How do interaction budget and training seed affect held-out
                returns? Train independent PPO policies and compare them with
                uniformly sampled actions on matched evaluation seeds.
              </p>
              <p>
                Record the software versions, hardware, revision, budget and
                episode-level scores. Treat runs trained from different seeds as
                independent experimental units.
              </p>
              <p>
                The agent learns from action-dependent rewards in Box2D.
                Simplified contacts and unlimited fuel limit these findings to
                the benchmark.
              </p>
              <p>
                Future work includes larger seed sets, uncertainty estimates
                across training runs, and efficiency comparisons.
              </p>
              <a href="https://arxiv.org/abs/1709.06560">
                Reproducibility in deep RL
              </a>{" "}
              · <a href="https://arxiv.org/abs/1707.06347">PPO paper</a> ·{" "}
              <a href="https://gymnasium.farama.org/environments/box2d/lunar_lander/">
                Benchmark documentation
              </a>
            </section>
            <section>
              <header>
                <h2>Experiment records</h2>
                <span>
                  <a href="/api/export/json">Export JSON</a> ·{" "}
                  <a href="/api/export/csv">CSV</a>
                </span>
              </header>
              <History runs={runs} />
              <h3>Recorded evaluation results</h3>
              {evaluations.length ? (
                evaluations.map((r) => (
                  <p key={r.id}>
                    {r.algorithm} · {r.id.slice(0, 8)} · {r.scores?.length}{" "}
                    episodes · mean return {display(r.mean)} points
                  </p>
                ))
              ) : (
                <p>Evaluate a policy to record its returns here.</p>
              )}
              <a href="https://github.com/jaitak2121-spec/LunarLanding/blob/main/EXPERIMENTS.md">
                Published protocol and measured results
              </a>
            </section>
          </>
        )}
        {page === 8 && <PolarPlanner />}
        {page === 7 && <MoonLab runs={runs} online={online} />}
        {page === 6 && (
          <>
            <section>
              <h2>Inside an episode</h2>
              <p className="loop">
                Observation → policy → action → environment → reward
              </p>
              <label>
                Explore a concept
                <select value={term} onChange={(e) => G(e.target.value)}>
                  {Object.keys(glossary).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <h3>{term}</h3>
              <p>{glossary[term]}</p>
              <Button onClick={() => P(1)}>Observe an episode</Button>
            </section>
            <EpisodeLesson episodes={replays} examples={examples} />
          </>
        )}
      </main>
    </div>
  );
}
const root =
  typeof document === "undefined" ? null : document.getElementById("root");
if (root) createRoot(root).render(<App />);
