import type { Policy } from "./publicMoonPhysics";
import type { Run } from "./data";

export type Checkpoint = { weights: number[][] };
export type Experiment = Run & { policy?: Checkpoint };
export type Job = {
  kind: "training" | "evaluation";
  site: string;
  seed: number;
  count: number;
  model: string;
  policy?: Checkpoint;
};
export type JobUpdate = { progress: number } | { result: Experiment } | { error: string };

export function features(observation: number[]) {
  return [1, ...observation.map((value) => Math.max(-2, Math.min(2, value)))];
}
export function dot(a: number[], b: number[]) {
  return a.reduce((total, value, i) => total + value * b[i], 0);
}
export function means(base: number[], weights: number[][], state: number[]) {
  return base.map((value, i) => value + dot(weights[i], state));
}
export function checkpointPolicy(base: Policy, checkpoint: Checkpoint): Policy {
  return (obs) => means(base(obs), checkpoint.weights, features(obs))
    .map((value) => Math.min(1, Math.max(-1, value)));
}

const database = () => new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open("lunarland-workstation", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("experiments", { keyPath: "id" });
  open.onerror = () => reject(open.error);
  open.onsuccess = () => resolve(open.result);
});

export async function loadExperiments(): Promise<Experiment[]> {
  const db = await database();
  try {
    const rows = await new Promise<Experiment[]>((resolve, reject) => {
      const query = db.transaction("experiments").objectStore("experiments").getAll();
      query.onsuccess = () => resolve(query.result);
      query.onerror = () => reject(query.error);
    });
    return rows.sort((a, b) => b.created.localeCompare(a.created));
  } finally { db.close(); }
}

export async function saveExperiment(record: Experiment) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("experiments", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error("Checkpoint storage unavailable."));
      tx.objectStore("experiments").put(record);
    });
  } finally { db.close(); }
}
