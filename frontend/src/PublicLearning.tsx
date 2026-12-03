import { useEffect, useRef, useState } from "react";
import { saveExperiment, type Experiment, type Job, type JobUpdate } from "./browserPolicy";
import { display } from "./data";

type Site = { id: string; name: string };
export default function PublicLearning({ sites, runs, onRecord }: {
  sites: Site[]; runs: Experiment[]; onRecord: (record: Experiment) => void;
}) {
  const worker = useRef<Worker | null>(null);
  const [site, setSite] = useState("connecting");
  const [model, setModel] = useState("published");
  const [mode, setMode] = useState<Job["kind"]>("training");
  const [seed, setSeed] = useState(11);
  const [count, setCount] = useState(16);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => () => worker.current?.terminate(), []);
  const busy = progress !== null;
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    setProgress(null);
  }
  function start() {
    if (worker.current) return;
    setError("");
    setMessage("");
    try {
      const next = new Worker(new URL("./ppo.worker.ts", import.meta.url), { type: "module" });
      worker.current = next;
      next.onmessage = async ({ data }: MessageEvent<JobUpdate>) => {
        if (worker.current !== next) return;
        if ("progress" in data) return setProgress(data.progress);
        if ("error" in data) { setError(data.error); stop(); return; }
        next.terminate();
        const record = data.result;
        try {
          await saveExperiment(record);
          onRecord(record);
          if (record.policy) setModel(record.id);
          setMessage(record.policy ? "Checkpoint saved. Select it under Flight policy in the 3D simulator."
            : "Evaluation saved. The results are available in Experiment comparison.");
        } catch (reason) { setError("Could not save this experiment in browser storage. " + String(reason)); }
        stop();
      };
      next.onerror = (event) => { setError(event.message || "The training worker could not start."); stop(); };
      const job: Job = { kind: mode, site, seed, count, model, policy: runs.find((r) => r.id === model)?.policy };
      next.postMessage(job);
      setProgress(0);
    } catch (reason) { stop(); setError(String(reason)); }
  }
  return <section>
    <h2>PPO training and evaluation</h2>
    <p>Train a small correction to the published 3D policy using clipped PPO, or evaluate a frozen policy on seeded approaches. Each episode runs on the selected NASA terrain. Keep this tab open while a job runs.</p>
    <form onSubmit={(event) => { event.preventDefault(); start(); }}>
      <fieldset disabled={busy} className="controls">
        <label>Experiment<select value={mode} onChange={(e) => {
          const kind = e.target.value as Job["kind"];
          setMode(kind);
          setSeed(kind === "training" ? 11 : 3000);
          if (kind === "training" && model === "random") setModel("published");
        }}><option value="training">Train a checkpoint</option><option value="evaluation">Evaluate a policy</option></select></label>
        <label>Terrain<select value={site} onChange={(e) => setSite(e.target.value)}>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        <label>Policy<select value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="published">Published 3D PPO</option>
          {mode === "evaluation" && <option value="random">Random baseline</option>}
          {runs.filter((r) => r.policy).map((r) => <option key={r.id} value={r.id}>PPO · {r.id.slice(0,8)}</option>)}
        </select></label>
        <label>First seed<input type="number" required min="0" max={2147483647-count} value={seed} onChange={(e) => setSeed(e.target.valueAsNumber)}/></label>
        <label>Episodes<input type="number" required min="1" max="256" value={count} onChange={(e) => setCount(e.target.valueAsNumber)}/></label>
        <button disabled={!sites.length}>{mode === "training" ? "Train PPO" : "Evaluate policy"}</button>
      </fieldset>
    </form>
    {busy && <div className="controls"><progress value={progress} max={count}/><span>{progress} / {count} episodes</span>
      <button onClick={() => { stop(); setMessage("Experiment stopped."); }}>Stop experiment</button></div>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {runs.length > 0 && <div className="scroll"><table><caption>Saved experiments on this device</caption>
      <thead><tr>{["Run", "Terrain", "Seeds", "Landings", "Mean return", "Steps"].map((k) => <th key={k}>{k}</th>)}</tr></thead>
      <tbody>{runs.map((r) => <tr key={r.id}><td>{r.kind} · {r.id.slice(0,8)}</td>
        <td>{sites.find((s) => s.id === r.config.site)?.name}</td><td>{r.config.seed}–{r.config.seed + (r.config.count ?? 1) - 1}</td>
        <td>{r.landings}/{r.config.count}</td><td>{display(r.mean)}</td><td>{display(r.steps)}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}
