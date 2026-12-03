import { createRoot } from "react-dom/client";
import MoonLab, { type Flight, type MoonRuntime } from "./MoonLab";
import { lazy, Suspense, useState, useEffect } from "react";
import { siteModel } from "./publicSite";
import { checkpointPolicy, loadExperiments, type Experiment } from "./browserPolicy";
import PublicLearning from "./PublicLearning";

const Planner = lazy(() => import("./PolarPlanner"));
const Showcase = lazy(() => import("./PublicShowcase"));
const Comparison = lazy(() => import("./Comparison").then((module) => ({ default: module.Comparison })));
import "./style.css";

const storageKey = "lunarland-public-replays-v1";
let replays: Flight[] = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (Array.isArray(saved)) replays = saved;
} catch {
  // A restricted browser can still replay flights from this session.
}
const runtime: MoonRuntime = {
  scene: async (site) => (await siteModel(site ?? "connecting")).terrain,
  async simulate(config) {
    const [input, { simulate, publishedPolicy }] = await Promise.all([
      siteModel(config.site ?? "connecting"), import("./publicMoonPhysics"),
    ]);
    let policy;
    if (config.model && !["fixed", "published"].includes(config.model)) {
      const checkpoint = (await loadExperiments()).find((run) => run.id === config.model)?.policy;
      if (!checkpoint) throw Error("This device does not have that checkpoint.");
      policy = checkpointPolicy(await publishedPolicy(), checkpoint);
    }
    const record = await simulate(input, config, policy);
    replays = [record, ...replays].slice(0, 20);
    try {
      localStorage.setItem(storageKey, JSON.stringify(replays));
    } catch {
      // Keep the current session's replay when storage is unavailable.
    }
    return record;
  },
  saved: () => replays,
};

const pages = {
  moon: "3D simulator", polar: "South Pole planner", showcase: "Landing showcase",
  training: "PPO training and evaluation", comparison: "Experiment comparison", research: "Research",
};
type Page = keyof typeof pages;
function currentPage(): Page {
  const tab = location.hash.slice(1) || new URLSearchParams(location.search).get("lab") || "moon";
  return Object.hasOwn(pages, tab) ? tab as Page : "moon";
}

function Workstation() {
  const [page, select] = useState(currentPage);
  const [runs, setRuns] = useState<Experiment[]>([]);
  const [sites, setSites] = useState<{ id: string; name: string }[]>([]);
  const [storageError, setStorageError] = useState("");
  useEffect(() => {
    const navigate = () => select(currentPage());
    addEventListener("hashchange", navigate);
    loadExperiments().then(setRuns).catch(() => setStorageError("Checkpoint storage is unavailable in this browser."));
    runtime.scene("connecting").then((terrain) => setSites(terrain.sites)).catch((e) => setStorageError(String(e)));
    return () => removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => { document.title = pages[page] + " · LunarLand AI"; }, [page]);
  return <main className="public-moon">
    <header><div><span>LunarLand AI</span><h1>Lunar landing workstation</h1></div>
      <a href="https://github.com/jaitak2121-spec/LunarLanding">Source code</a></header>
    <nav className="workstation-tabs" aria-label="Workstation">
      {Object.entries(pages).map(([id, label]) => <a key={id} href={"#" + id}
        aria-current={id === page ? "page" : undefined}>{label}</a>)}
    </nav>
    <details className="moon-conditions"><summary>Original Python workstation</summary>
      <p>Start an isolated Binder session for the live Box2D laboratory, full Stable-Baselines3 training,
        model library and exports. Startup depends on available capacity. Download experiments before the session expires.</p>
      <a href="https://mybinder.org/v2/gh/jaitak2121-spec/LunarLanding/main?urlpath=workstation%2Findex.html"
        target="_blank" rel="noreferrer">Launch Python workstation in a new tab</a>
    </details>
    {storageError && <p role="alert">{storageError}</p>}
    <div hidden={page !== "moon"}>
      <MoonLab runs={runs} online publicRuntime={runtime}/>
      <p>Flights run in your browser. Saved replays stay on this device.</p>
    </div>
    <div hidden={page !== "training"}>
      <PublicLearning sites={sites} runs={runs} onRecord={(record) => setRuns((old) => [record, ...old])}/>
    </div>
    <Suspense fallback={<p role="status">Loading {pages[page]}…</p>}>
      {page === "polar" && <Planner/>}
      {page === "showcase" && <Showcase/>}
      {page === "comparison" && <><h2>Experiment comparison</h2><Comparison runs={runs}/></>}
    </Suspense>
    {page === "research" && <section><h2>Research and data</h2>
      <p>Explore the training protocol, benchmark results and terrain sources used in the workstation.</p>
      <ul>{[["PPO benchmark experiments","EXPERIMENTS.md"],["South Pole site study","POLAR-STUDY.md"],
        ["Simulation assumptions and limitations","LIMITATIONS.md"],["System architecture","ARCHITECTURE.md"]].map(([label,file]) =>
          <li key={file}><a href={"https://github.com/jaitak2121-spec/LunarLanding/blob/main/"+file}>{label}</a></li>)}</ul>
    </section>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<Workstation/>);
