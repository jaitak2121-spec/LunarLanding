import { createRoot } from "react-dom/client";
import MoonLab, { type Flight, type MoonRuntime } from "./MoonLab";
import type { SiteModel } from "./publicMoonPhysics";
import "./style.css";

const sites = new Map<string, SiteModel>();
async function siteModel(id: string) {
  const cached = sites.get(id);
  if (cached) return cached;
  const response = await fetch(import.meta.env.BASE_URL + "moon-sites/" + encodeURIComponent(id) + ".json");
  if (!response.ok) throw Error("Lunar terrain could not be loaded. Try again.");
  const model: SiteModel = await response.json();
  sites.set(id, model);
  return model;
}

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
    const [input, { simulate }] = await Promise.all([
      siteModel(config.site ?? "connecting"), import("./publicMoonPhysics"),
    ]);
    const record = await simulate(input, config);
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

document.title = "LunarLand AI · South Pole simulator";
createRoot(document.getElementById("root")!).render(
  <main className="public-moon">
    <header>
      <div>
        <span>LunarLand AI</span>
        <h1>South Pole flight simulator</h1>
      </div>
      <a href="https://github.com/jaitak2121-spec/LunarLanding">Source code</a>
    </header>
    <MoonLab runs={[]} online publicRuntime={runtime} />
    <p>Flights run in your browser. Saved replays stay on this device.</p>
  </main>,
);
