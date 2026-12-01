import { useEffect, useState } from "react";
import { display, request, type Run, type Frame } from "./data";

const actionNames = [
  "Coast",
  "Fire left engine",
  "Fire main engine",
  "Fire right engine",
];

export function EpisodeLesson({ episodes }: { episodes: Run[] }) {
  const [selected, select] = useState("");
  const run = episodes.find((r) => r.id === selected) ?? episodes[0];
  const [frames, setFrames] = useState<Frame[]>([]);
  const [position, seek] = useState(0);
  const [error, setError] = useState("");
  const id = run?.id;
  useEffect(() => {
    let current = true;
    setFrames([]);
    seek(0);
    setError("");
    if (id)
      request<Frame[]>("replay/" + id)
        .then((data) => {
          if (current) setFrames(data);
        })
        .catch((reason) => {
          if (current) setError(String(reason));
        });
    return () => {
      current = false;
    };
  }, [id]);
  const frame = frames[position];
  const previous = frames[position - 1];
  return (
    <section>
      <h2>Explore a recorded trajectory</h2>
      {!run ? (
        <p>
          Complete an episode in the simulation laboratory to inspect its action
          and reward history.
        </p>
      ) : (
        <>
          <label>
            Recorded episode
            <select value={id} onChange={(e) => select(e.target.value)}>
              {episodes.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.algorithm} · seed {r.config.seed} · {r.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          {frame ? (
            <div className="episode-lesson">
              <figure>
                <img
                  src={"data:image/webp;base64," + frame.image}
                  alt={"Recorded lander at step " + frame.step}
                />
                <figcaption>
                  Step {frame.step} · {run.algorithm} policy
                </figcaption>
              </figure>
              <div>
                <label>
                  Recorded frame
                  <input
                    type="range"
                    min={0}
                    max={frames.length - 1}
                    value={position}
                    onChange={(e) => seek(Number(e.target.value))}
                  />
                </label>
                <dl>
                  <dt>Action on this step</dt>
                  <dd>
                    {frame.action === null
                      ? "Initial observation"
                      : actionNames[frame.action]}
                  </dd>
                  <dt>Vertical velocity (benchmark units)</dt>
                  <dd>{display(frame.observation[3])}</dd>
                  <dt>Reward since previous frame (points)</dt>
                  <dd>
                    {previous ? display(frame.reward - previous.reward) : "—"}
                  </dd>
                  <dt>Accumulated return (points)</dt>
                  <dd>{display(frame.reward)}</dd>
                </dl>
                <p>
                  A frame can span several physics steps. The reward difference
                  includes every action between the two frames.
                </p>
              </div>
            </div>
          ) : (
            !error && <p role="status">Loading recorded frames…</p>
          )}
        </>
      )}
    </section>
  );
}
