import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useState } from "react";
import type { Run } from "./data";

function Plot({
  title,
  source,
  rows,
  unit,
}: {
  title: string;
  source: string;
  rows: { label: string; value: number }[];
  unit: string;
}) {
  if (!rows.length)
    return (
      <section>
        <h2>{title}</h2>
        <p>No completed measurements for this chart yet.</p>
      </section>
    );
  return (
    <section>
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={rows}>
          <CartesianGrid stroke="#203444" />
          <XAxis dataKey="label" tick={{ fill: "#acbdce" }} />
          <YAxis tick={{ fill: "#acbdce" }} />
          <Tooltip />
          <Bar dataKey="value" name={unit} fill="#7ba9cf" />
        </BarChart>
      </ResponsiveContainer>
      <small>{source}</small>
    </section>
  );
}
export function Comparison({ runs }: { runs: Run[] }) {
  const jobs = runs.filter(
    (r) => r.kind === "training" && r.status === "completed",
  );
  const evaluations = runs.filter((r) => r.kind === "evaluation");
  const [selected, select] = useState("");
  const evaluation =
    evaluations.find((r) => r.id === selected) ?? evaluations[0];
  // One point per trained policy, even when its checkpoint was evaluated repeatedly.
  const independent = jobs.flatMap((training) => {
    const match = evaluations.find(
      (r) =>
        r.config.model === training.id &&
        r.config.seed === evaluation?.config.seed &&
        r.config.count === evaluation?.config.count &&
        r.config.site === evaluation?.config.site,
    );
    return match?.mean != null
      ? [
          {
            label: training.config.seed + " · " + training.id.slice(0, 4),
            value: match.mean,
          },
        ]
      : [];
  });
  const baseline = evaluations.find(
    (r) =>
      r.algorithm === "Random" &&
      r.config.seed === evaluation?.config.seed &&
      r.config.count === evaluation?.config.count &&
        r.config.site === evaluation?.config.site,
  );
  const returns = evaluation?.scores ?? [];
  const bins = new Map<number, number>();
  for (const score of returns) {
    const lower = Math.floor(score / 25) * 25;
    bins.set(lower, (bins.get(lower) ?? 0) + 1);
  }
  return (
    <>
      <label>
        Inspect evaluation
        <select
          value={evaluation?.id ?? ""}
          onChange={(e) => select(e.target.value)}
        >
          {evaluations.map((r) => (
            <option value={r.id} key={r.id}>
              {r.algorithm} · {r.id.slice(0, 8)} · {r.config.count} episodes
            </option>
          ))}
        </select>
      </label>
      {evaluation && (
        <p>
          Evaluation seeds {evaluation.config.seed}–
          {evaluation.config.seed + returns.length - 1}.{" "}
          {baseline?.mean != null
            ? "Matched random baseline mean: " +
              baseline.mean.toLocaleString(undefined, {
                maximumFractionDigits: 2,
              }) +
              " points."
            : "Evaluate the random policy on this seed range to add a matched baseline."}
        </p>
      )}
      <Plot
        title="Evaluation by training seed"
        unit="Mean return (points)"
        rows={independent}
        source="Training seed and run × mean return (points) · latest evaluation per final policy on the selected seeds"
      />
      <Plot
        title="Evaluation reward distribution"
        unit="Episodes"
        rows={Array.from(bins)
          .sort(([a], [b]) => a - b)
          .map(([v, n]) => ({ label: String(v), value: n }))}
        source="Lower edge of 25-point return bin × episodes · selected evaluation"
      />
      <Plot
        title="Return across evaluation seeds"
        unit="Return (points)"
        rows={returns.map((value, i) => ({
          label: String(evaluation!.config.seed + i),
          value,
        }))}
        source="Environment seed × return (points) · selected evaluation"
      />
      <Plot
        title="Training duration"
        unit="Seconds"
        rows={jobs.map((r) => ({ label: r.id.slice(0, 6), value: r.seconds! }))}
        source="Training run × wall-clock seconds · completed training records"
      />
      <Plot
        title="Checkpoint size"
        unit="KiB"
        rows={jobs
          .filter((r) => r.bytes)
          .map((r) => ({ label: r.id.slice(0, 6), value: r.bytes! / 1024 }))}
        source="Training run × checkpoint size (KiB) · file size at validation"
      />
    </>
  );
}
