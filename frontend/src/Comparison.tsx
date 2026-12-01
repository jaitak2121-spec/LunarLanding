import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
  if (!rows.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={rows}>
          <CartesianGrid stroke="#203444" />
          <XAxis dataKey="label" />
          <YAxis />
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
  const evaluation = runs.find((r) => r.kind === "evaluation");
  const returns = evaluation?.scores ?? [];
  const bins = new Map<number, number>();
  for (const score of returns) {
    const lower = Math.floor(score / 25) * 25;
    bins.set(lower, (bins.get(lower) ?? 0) + 1);
  }
  return (
    <>
      <Plot
        title="Latest evaluation reward distribution"
        unit="Episodes"
        rows={Array.from(bins)
          .sort(([a], [b]) => a - b)
          .map(([v, n]) => ({ label: String(v), value: n }))}
        source="Lower edge of 25-point return bin × episodes · latest saved evaluation"
      />
      <Plot
        title="Return across evaluation seeds"
        unit="Return (points)"
        rows={returns.map((value, i) => ({
          label: String(evaluation!.config.seed + i),
          value,
        }))}
        source="Environment seed × return (points) · latest saved evaluation"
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
