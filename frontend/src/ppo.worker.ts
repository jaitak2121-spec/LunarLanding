import { publishedPolicy, simulate } from "./publicMoonPhysics";
import { siteModel } from "./publicSite";
import { dot, features, means, type Experiment, type Job, type JobUpdate } from "./browserPolicy";

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let n = Math.imul(state ^ state >>> 15, 1 | state);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

const sigma = 0.24;
const zeros = () => Array<number>(14).fill(0);
type Sample = {
  state: number[]; base: number[]; action: number[]; oldMean: number[];
  value: number; advantage: number; target: number;
};

// Gaussian policy uses the sampled action for its likelihood, then clips it for the actuator.
function update(samples: Sample[], weights: number[][], critic: number[]) {
  const avg = samples.reduce((s, x) => s + x.advantage, 0) / samples.length;
  const sd = Math.sqrt(samples.reduce((s, x) => s + (x.advantage - avg) ** 2, 0) / samples.length + 1e-8);
  for (let epoch = 0; epoch < 6; epoch++) {
    const gradients = weights.map(zeros);
    const valueGradient = zeros();
    for (const sample of samples) {
      const { state, action, oldMean, base, target } = sample;
      const mean = means(base, weights, state);
      const difference = action.map((a, i) => a - mean[i]);
      const logRatio = action.reduce((sum, a, i) =>
        sum + ((a - oldMean[i]) ** 2 - difference[i] ** 2) / (2 * sigma ** 2), 0);
      const ratio = Math.exp(Math.max(-20, Math.min(20, logRatio)));
      const advantage = (sample.advantage - avg) / sd;
      const clipped = advantage > 0 ? ratio > 1.2 : ratio < 0.8;
      const valueError = target - dot(critic, state);
      for (let j = 0; j < state.length; j++) {
        valueGradient[j] += valueError * state[j];
        if (!clipped) for (let i = 0; i < 4; i++)
          gradients[i][j] += advantage * ratio * difference[i] * state[j] / sigma ** 2;
      }
    }
    for (let j = 0; j < critic.length; j++) {
      critic[j] += .025 * valueGradient[j] / samples.length;
      for (let i = 0; i < 4; i++)
        weights[i][j] += .007 * gradients[i][j] / samples.length;
    }
  }
}

const send = (message: JobUpdate) => self.postMessage(message);
self.onmessage = async ({ data: job }: MessageEvent<Job>) => {
  try {
    const site = await siteModel(job.site);
    const base = await publishedPolicy();
    const rng = random(job.seed ^ 0x452821e6);
    const gaussian = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    const weights = job.policy?.weights.map((row) => [...row]) ?? Array.from({ length: 4 }, zeros);
    const critic = zeros();
    const training = job.kind === "training";
    const started = performance.now();
    const scores: number[] = [];
    let landings = 0, steps = 0;
    const episodes = [];
    let batch: Sample[] = [];
    let versions: Record<string, string> = {};
    for (let i = 0; i < job.count; i++) {
      const seed = job.seed + i;
      const start = random(seed);
      const baselineRng = random(seed ^ 0x452821e6);
      const uniform = (min: number, max: number) => min + (max - min) * start();
      const initial = { x: uniform(-.7,.7), y: uniform(-.7,.7), z: uniform(1.1,2.6),
        vx: uniform(-.2,.2), vy: uniform(-.2,.2), vz: uniform(-.45,-.05),
        roll: uniform(-8,8), pitch: uniform(-8,8), yaw: uniform(-12,12) };
      const samples: Sample[] = [];
      const flight = await simulate(site, { seed, site: job.site, model: job.model, initial,
        controls: site.terrain.control_defaults }, (obs) => {
        if (job.model === "random" && !training) return Array.from({length: 4}, () => 2 * baselineRng() - 1);
        const state = features(obs);
        const output = base(obs);
        const mean = means(output, weights, state);
        const action = training ? mean.map((v) => v + sigma * gaussian()) : mean;
        if (training) samples.push({ state, base: output, oldMean: mean, action,
          value: dot(critic, state), advantage: 0, target: 0 });
        return action.map((value) => Math.max(-1, Math.min(1, value)));
      });
      versions = flight.versions;
      const reward = flight.reward!;
      scores.push(reward);
      landings += Number(flight.outcome === "Landed");
      steps += flight.steps!;
      episodes.push({ step: steps, reward });
      if (training) {
        let nextValue = 0, advantage = 0;
        for (let t = samples.length - 1; t >= 0; t--) {
          const stepReward = flight.frames[t + 1].reward - flight.frames[t].reward;
          const sample = samples[t];
          advantage = stepReward + .99 * nextValue - sample.value + .99 * .95 * advantage;
          sample.advantage = advantage;
          sample.target = advantage + sample.value;
          nextValue = sample.value;
        }
        batch.push(...samples);
        if ((i + 1) % 4 === 0 || i + 1 === job.count) {
          update(batch, weights, critic);
          batch = [];
        }
      }
      send({ progress: i + 1 });
    }
    const id = crypto.randomUUID();
    const record: Experiment = { id, kind: job.kind, created: new Date().toISOString(), status: "completed",
      environment: "MoonLander3D-v1", algorithm: job.model === "random" ? "Random" : "PPO",
      config: { model: job.model, seed: job.seed, count: job.count, site: job.site },
      steps, episodes, scores, landings, mean: scores.reduce((a,b) => a+b,0) / scores.length,
      seconds: (performance.now() - started) / 1000, versions };
    if (training) {
      record.checkpoint = id;
      record.policy = { weights };
      record.bytes = new Blob([JSON.stringify(record.policy)]).size;
    }
    send({ result: record });
  } catch (error) { send({ error: String(error) }); }
};
