import { display, type Run } from "./data";

export function TrainingDetails({ run, runs }: { run: Run; runs: Run[] }) {
  const checkpoints = runs.filter(
    (r) => r.parent === run.id || (r.id === run.id && r.status === "completed"),
  );
  return (
    <section>
      <h2>Training log</h2>
      <p>Backend process peak memory: {display(run.process_peak_mib)} MiB</p>
      {run.logs?.length ? (
        <ol>
          {run.logs.map((entry, i) => (
            <li key={i}>
              <time>{new Date(entry.at).toLocaleTimeString()}</time> ·{" "}
              {entry.message}
            </li>
          ))}
        </ol>
      ) : (
        <p>No log entries recorded for this run.</p>
      )}
      <h3>Checkpoint history</h3>
      {checkpoints.length ? (
        <ul>
          {checkpoints.map((r) => (
            <li key={r.id}>
              {display(r.steps)} interactions · {r.id.slice(0, 8)} ·{" "}
              {r.checkpoint ? "Available" : "Unavailable"}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          Checkpoints appear after a scheduled save or successful completion.
        </p>
      )}
    </section>
  );
}
