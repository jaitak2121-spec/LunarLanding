import { Play } from "lucide-react";
import { display, type Run } from "./data";
import { Button } from "./components/ui/button";

const outcomes: Record<string, { title: string; button: string }> = {
  landed: { title: "Successful landing", button: "Watch landing" },
  failed: { title: "Failed approach", button: "Watch failed approach" },
  timeout: { title: "Episode time limit", button: "Watch time limit" },
};

export function ReplayOptions({
  local,
  examples,
}: {
  local: Run[];
  examples: Run[];
}) {
  return (
    <>
      {examples.length > 0 && (
        <optgroup label="Published examples">
          {examples.map((r) => (
            <option key={r.id} value={r.id}>
              {r.outcome} · seed {r.config.seed}
            </option>
          ))}
        </optgroup>
      )}
      {local.length > 0 && (
        <optgroup label="Local recordings">
          {local.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id.slice(0, 8)} · {r.outcome}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}

export function Showcase({
  examples,
  play,
  busy,
  error,
}: {
  examples: Run[];
  play: (r: Run) => void;
  busy: boolean;
  error: string;
}) {
  return (
    <section className="flight-showcase">
      <header>
        <h2>Recorded flights</h2>
        <small>Published benchmark episodes</small>
      </header>
      {error && <p role="alert">{error}</p>}
      {!examples.length && !error && <p>Loading recorded flights…</p>}
      <div className="flight-list">
        {examples.map((r) => (
          <article key={r.id}>
            <h3>{outcomes[r.id]?.title ?? r.outcome}</h3>
            <p>
              {r.algorithm} · seed {r.config.seed}
              <br />
              {display(r.steps)} steps · {display(r.reward)} points
            </p>
            <Button disabled={busy} onClick={() => play(r)}>
              <Play aria-hidden="true" size={15} />
              {outcomes[r.id]?.button ?? "Watch recording"}
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
