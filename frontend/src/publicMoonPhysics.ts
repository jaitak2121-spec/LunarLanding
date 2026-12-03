import loadMujoco, { type MjData } from "@mujoco/mujoco";
import wasmUrl from "@mujoco/mujoco/mujoco.wasm?url";
import type { Flight } from "./MoonLab";
import type { MoonScenario } from "./MoonConditions";
import { elevation, type MoonFrame, type MoonTerrain } from "./MoonScene";

export type SiteModel = {
  terrain: MoonTerrain;
  xml: string;
  base: number;
  relief: number;
  gravity: number;
  decimation: number;
  step_limit: number;
};

let engine: ReturnType<typeof loadMujoco> | undefined;
type Layer = { weight: number[][]; bias: number[] };
export type Policy = (observation: number[]) => number[];
function observe(data: MjData) {
  const [x, y, z, w, a, b, c] = data.qpos;
  const sign = w < 0 ? -1 : 1;
  return [x / 2, y / 2, (z - 0.395) / 2, w * sign, a * sign, b * sign, c * sign, ...data.qvel];
}
export function publishedPolicy() {
  actor ??= loadActor().catch((error) => { actor = undefined; throw error; });
  return actor;
}

let actor: Promise<Policy> | undefined;

async function loadActor(): Promise<Policy> {
  const response = await fetch(import.meta.env.BASE_URL + "moon-sites/ppo-actor.json");
  if (!response.ok) throw Error("Could not load the trained PPO model. Try again.");
  const layers: Layer[] = await response.json();
  return (observation) => {
    let values = Float32Array.from(observation);
    for (const [index, layer] of layers.entries()) {
      const output = new Float32Array(layer.bias.length);
      for (const [i, row] of layer.weight.entries()) {
        let sum = layer.bias[i];
        for (let j = 0; j < row.length; j++) sum += row[j] * values[j];
        output[i] = index === layers.length - 1 ? Math.max(-1, Math.min(1, sum)) : Math.tanh(sum);
      }
      values = output;
    }
    return Array.from(values);
  };
}
const vec3 = (values: Float64Array, start = 0): MoonFrame["position"] =>
  [values[start], values[start + 1], values[start + 2]];
const norm = (values: Float64Array) => Math.hypot(...values);
const potential = (data: MjData) => {
  const [x, y, z] = data.qpos;
  return -4 * Math.hypot(x, y) - 3 * Math.abs(z - 0.395) -
    1.6 * norm(data.qvel.subarray(0, 3)) - 9 * (1 - data.xmat[17]);
};

function contactOutcome(data: MjData, hull: number, incoming: MoonFrame["velocity"], pad: number) {
  const contacts = data.contact;
  const first = contacts.get(0)!;
  let point = vec3(first.pos);
  first.delete();
  let hullHit = false;
  for (let i = 0; i < data.ncon; i++) {
    const hit = contacts.get(i)!;
    hullHit = hit.geom[0] === hull || hit.geom[1] === hull;
    if (hullHit) point = vec3(hit.pos);
    hit.delete();
    if (hullHit) break;
  }
  const horizontal = Math.hypot(incoming[0], incoming[1]);
  const vertical = incoming[2];
  const upright = data.xmat[17];
  let reason = null;
  if (hullHit) reason = "The hull struck the terrain.";
  else if (horizontal > 0.55 || vertical < -0.75 || vertical > 0.15)
    reason = "The lander hit the terrain outside its approach speed limits.";
  else if (upright <= 0.96 || norm(data.qvel.subarray(3)) >= 0.65)
    reason = "The lander was tilted or rotating too quickly at contact.";
  let outcome = reason ? "Crash landing" : "Landed";
  if (!reason && Math.hypot(data.qpos[0], data.qpos[1]) > pad - 0.45) {
    outcome = "Off-pad touchdown";
    reason = "The lander touched down outside the pad safety margin.";
  }
  return { outcome, contact: { point, vertical_speed: vertical, horizontal_speed: horizontal, reason } };
}

export async function simulate(site: SiteModel, config: MoonScenario["config"], customPolicy?: Policy): Promise<Flight> {
  engine ??= loadMujoco({ locateFile: () => wasmUrl }).catch((error) => {
    engine = undefined;
    throw error;
  });
  const mj = await engine;
  const policy = customPolicy ?? (config.model === "published" ? await publishedPolicy() : undefined);
  if (!policy && config.model !== "fixed") {
    throw Error("Choose the published PPO model or fixed controls for a public flight.");
  }
  const { terrain, base, relief, gravity, decimation, step_limit: limit } = site;
  const model = mj.MjModel.from_xml_string(site.xml);
  const data = new mj.MjData(model);
  try {
    model.hfield_data.set(terrain.height.map((height) => (height - base) / relief));
    const preset = terrain.scenarios.find(({ id }) => id === (policy ? "ppo-standard" : "landing"));
    const initial = config.initial ?? preset!.config.initial!;
    const { x, y, z, vx, vy, vz, roll, pitch, yaw } = initial;
    if (Math.hypot(x, y) >= 3)
      throw Error("Start within 3 m of the center of the test range.");
    data.qpos.set([x, y, z]);
    data.qvel.set([vx, vy, vz]);
    mj.mju_euler2Quat(data.qpos.subarray(3), [roll, pitch, yaw].map((angle) => angle * Math.PI / 180), "xyz");
    mj.mj_forward(model, data);
    if (data.ncon || z <= elevation(terrain, x, y))
      throw Error("The starting pose touches the terrain. Raise the altitude or reduce the tilt.");

    const hull = mj.mj_name2id(model, mj.mjtObj.mjOBJ_GEOM.value, "hull");
    const { throttle, roll: rollCommand, pitch: pitchCommand, yaw: yawCommand } = config.controls;
    const fixedAction = [2 * throttle - 1, rollCommand, pitchCommand, yawCommand];
    const gains = [0.24, 0.24, 0.16];
    const frames: MoonFrame[] = [];
    let total = 0;
    let previous = potential(data);
    let outcome;
    let contact: Flight["contact"] = null;
    function frame(step: number, throttle: number | null): MoonFrame {
      const [w, a, b, c] = data.qpos.subarray(3);
      return { step, position: vec3(data.qpos), velocity: vec3(data.qvel),
        rotation: [w, a, b, c], reward: total, throttle };
    }
    frames.push(frame(0, null));
    for (let step = 1; step <= limit; step++) {
      const [action, ...command] = policy ? policy(observe(data)) : fixedAction;
      const thrust = model.body_mass[1] * gravity * (1 + action);
      const attitudeCost = 0.018 * command.reduce((sum, value) => sum + value ** 2, 0);
      for (let tick = 0; tick < decimation; tick++) {
        const rotation: Float64Array = data.xmat.subarray(9, 18);
        const torque = command.map((value, axis) => value * gains[axis] - 0.29 * data.qvel[3 + axis]);
        const force: Float64Array = data.xfrc_applied;
        for (let axis = 0; axis < 3; axis++) {
          const row = axis * 3;
          force[6 + axis] = rotation[row + 2] * thrust;
          force[9 + axis] = torque[0] * rotation[row] + torque[1] * rotation[row + 1] + torque[2] * rotation[row + 2];
        }
        const incoming = vec3(data.qvel);
        mj.mj_step(model, data);
        if (data.ncon) {
          ({ outcome, contact } = contactOutcome(data, hull, incoming, terrain.pad));
          break;
        }
      }
      const [x, y, z] = data.qpos;
      if (!outcome && (Math.hypot(x, y) > 3 || z > 4)) outcome = "Out of bounds";
      if (!outcome && data.xmat[17] < 0.5) outcome = "Unstable attitude";
      if (!outcome && step === limit) outcome = "Time limit";
      const score = potential(data);
      const descent = -Math.max(0.22, Math.min(0.7, (z - 0.395) * 0.66));
      const guidance = 0.13 * Math.abs(data.qvel[2] - descent) +
        0.13 * Math.hypot(x, y) + 0.27 * (1 - data.xmat[17]);
      total += score - previous - 0.07 - guidance - attitudeCost;
      total += outcome === "Landed" ? 40 : outcome === "Time limit" ? -10 : outcome ? -25 : 0;
      previous = score;
      frames.push(frame(step, action));
      if (outcome) break;
    }
    return {
      id: crypto.randomUUID(), created: new Date().toISOString(), environment: "MoonLander3D-v1",
      kind: "simulation", algorithm: policy ? "PPO" : "Fixed controls", status: "completed",
      config: { ...config, initial, model: config.model! }, versions: { mujoco: mj.mj_versionString() },
      steps: frames.length - 1, fps: 20, reward: total, outcome, contact, frames,
    };
  } finally {
    data.delete();
    model.delete();
  }
}
