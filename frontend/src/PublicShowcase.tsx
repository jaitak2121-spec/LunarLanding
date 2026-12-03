import { useEffect, useState } from "react";
import { request, type Frame, type Run } from "./data";
import { Showcase } from "./Showcase";
import EpisodeViewport from "./EpisodeViewport";
import { EpisodeLesson } from "./EpisodeLesson";

export default function PublicShowcase() {
  const [examples, setExamples] = useState<Run[]>([]);
  const [run, setRun] = useState<Run>();
  const [frames, setFrames] = useState<Frame[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, play] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { request<Run[]>("showcase").then(setExamples).catch((e) => setError(String(e))); }, []);
  useEffect(() => {
    if (!playing || !run || !frames.length) return;
    if (index === frames.length - 1) { play(false); return; }
    const wait = (frames[index+1].step - frames[index].step) * 1000 / (run.fps ?? 50);
    const timer = setTimeout(() => setIndex(index + 1), wait);
    return () => clearTimeout(timer);
  }, [playing, frames, index, run]);
  async function watch(record: Run) {
    setBusy(true); setError(""); play(false);
    try {
      const data = await request<Frame[]>("showcase/" + record.id);
      setFrames(data); setRun(record); setIndex(0); play(true);
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  return <>
    <Showcase examples={examples} play={watch} busy={busy} error={error}/>
    {run && <section>
      <h2>{run.outcome} · seed {run.config.seed}</h2>
      <EpisodeViewport first={frames[0]} frame={frames[index]}/>
      <div className="controls"><button onClick={() => {
        if (index === frames.length-1) setIndex(0);
        play(!playing || index === frames.length-1);
      }}>{playing ? "Pause recording" : "Play recording"}</button>
      <label>Recording timeline<input type="range" min="0" max={frames.length-1} value={index}
        onChange={(e) => { play(false); setIndex(Number(e.target.value)); }}/></label>
      <output>Step {frames[index]?.step} / {run.steps}</output></div>
    </section>}
    {examples.length > 0 && <EpisodeLesson episodes={[]} examples={examples}/>}
  </>;
}
