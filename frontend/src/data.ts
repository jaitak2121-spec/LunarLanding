export type Frame = {
  step: number;
  reward: number;
  observation: number[];
  image: string;
  action: number | null;
};
export type Run = {
  id: string;
  created: string;
  kind: string;
  algorithm: string;
  status: string;
  config: { seed: number; model?: string; steps?: number; count?: number };
  steps?: number;
  seconds?: number;
  episodes?: { step: number; reward: number }[];
  scores?: number[];
  mean?: number;
  sd?: number;
  mean_ci95?: number[];
  bytes?: number;
  checkpoint?: string;
  versions: Record<string, string>;
  reward?: number;
  frames?: Frame[];
  fps?: number;
  outcome?: string;
  error?: string;
};
export async function request<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error((await r.text()).slice(0, 300));
  return r.json();
}
export const display = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
