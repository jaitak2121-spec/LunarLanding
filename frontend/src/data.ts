export type WorldPoint = [number, number];
export type SceneGeometry = {
  width: number;
  height: number;
  terrain: WorldPoint[];
  pad: [WorldPoint, WorldPoint];
};
export type VehicleGeometry = {
  hull: WorldPoint[];
  legs: [WorldPoint[], WorldPoint[]];
};
export type Frame = {
  scene?: SceneGeometry;
  geometry?: VehicleGeometry;
  step: number;
  reward: number;
  observation: number[];
  image: string;
  action: number | null;
};
export type Run = {
  id: string;
  environment?: string;
  landings?: number;
  created: string;
  kind: string;
  algorithm: string;
  status: string;
  config: { seed: number; model?: string; steps?: number; count?: number; site?: string | null };
  steps?: number;
  seconds?: number;
  episodes?: { step: number; reward: number }[];
  scores?: number[];
  mean?: number;
  sd?: number;
  mean_ci95?: number[];
  bytes?: number;
  parent?: string;
  process_peak_mib?: number;
  logs?: { at: string; message: string }[];
  checkpoint?: string;
  versions: Record<string, string>;
  reward?: number;
  frames?: Frame[];
  fps?: number;
  outcome?: string;
  end_reason?:
    | "step_limit"
    | "settled"
    | "terrain_impact"
    | "range_exit"
    | null;
  contact?: {
    point: [number, number, number];
    vertical_speed: number;
    horizontal_speed: number;
    reason: string | null;
  } | null;
  error?: string;
};
export function socketURL(route: string) {
  const url = new URL("api/" + route, document.baseURI);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return url;
}

export async function request<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  if (import.meta.env.MODE === "public-flight" && body === undefined && !method) {
    const file = path === "polar/atlas" ? "atlas" : path === "showcase" ? "showcase"
      : path.startsWith("showcase/") ? path.slice("showcase/".length) : null;
    if (file) {
      const result = await fetch(import.meta.env.BASE_URL + "workstation/" + encodeURIComponent(file) + ".json");
      if (!result.ok) throw Error("Could not load the workstation data. Try again.");
      return result.json();
    }
  }
  const r = await fetch("api/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    const detail = error?.detail;
    if (Array.isArray(detail)) {
      throw Error(
        detail
          .map((issue) => issue.loc.slice(1).join(".") + " " + issue.msg)
          .join(". "),
      );
    }
    throw Error(
      typeof detail === "string"
        ? detail
        : "Request failed. Check the backend connection and try again.",
    );
  }
  return r.json();
}
export const display = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
