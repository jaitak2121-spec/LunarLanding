"""An educational six-degree-of-freedom landing benchmark with MuJoCo contacts."""
from contextlib import closing

import gymnasium as gym
import mujoco
import numpy as np

MOON = "MoonLander3D-v1"
GRAVITY = 1.625
SIZE = 8.0
GRID = 65
PAD = 1.35
DECIMATION = 5
STEP_LIMIT = 200
XML = """
<mujoco model="MoonLander3D">
  <option timestep=".01" gravity="0 0 -1.625" integrator="implicitfast"/>
  <asset><hfield name="terrain" nrow="65" ncol="65" size="8 8 .55 .4"/></asset>
  <worldbody>
    <geom name="regolith" type="hfield" hfield="terrain" pos="0 0 -.22" friction=".85 .02 .001"/>
    <body name="lander">
      <freejoint/>
      <geom name="hull" type="box" size=".27 .27 .18" mass="1.7"/>
      <geom name="foot1" type="sphere" pos=" .38  .38 -.32" size=".075" mass=".075"/>
      <geom name="foot2" type="sphere" pos="-.38  .38 -.32" size=".075" mass=".075"/>
      <geom name="foot3" type="sphere" pos="-.38 -.38 -.32" size=".075" mass=".075"/>
      <geom name="foot4" type="sphere" pos=" .38 -.38 -.32" size=".075" mass=".075"/>
    </body>
  </worldbody>
</mujoco>
"""


def surface():
    axis = np.linspace(-SIZE, SIZE, GRID)
    x, y = np.meshgrid(axis, axis)
    radius = np.hypot(x, y)
    texture = .055 * (np.sin(1.2*x + .4*y) + np.cos(1.5*y - .3*x))
    for cx, cy, width, depth in [(-3.5, 2.5, 1.25, .18), (3.5, -2, .88, .14), (4, 4, 1.1, .13)]:
        distance = np.hypot(x-cx, y-cy) / width
        texture += depth * (.50 * np.exp(-((distance - 1) / .25)**2) - np.exp(-distance**2 * 2))
    return texture * np.clip((radius - 1.65) / .8, 0, 1)


class MoonLander(gym.Env):
    """Throttle and three body-axis moments steer a free rigid body."""

    metadata = {"render_fps": 20}

    def __init__(self, height=None):
        super().__init__()
        xml, base, relief = terrain_model(height)
        self.model = mujoco.MjModel.from_xml_string(xml)
        self.data = mujoco.MjData(self.model)
        self.height = surface() if height is None else height
        self.model.hfield_data[:] = ((self.height - base) / relief).ravel()
        self.action_space = gym.spaces.Box(-1, 1, (4,), dtype=np.float32)
        self.observation_space = gym.spaces.Box(-np.inf, np.inf, (13,), dtype=np.float32)
        self.mass = self.model.body_mass[1]
        self.hull = self.model.geom("hull").id
        self.steps = 0

    def observe(self):
        position = (self.data.qpos[:3] - [0, 0, .395]) / 2
        quaternion = self.data.qpos[3:].copy()
        if quaternion[0] < 0:
            quaternion *= -1
        return np.concatenate((position, quaternion, self.data.qvel)).astype(np.float32)

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        mujoco.mj_resetData(self.model, self.data)
        radius = self.np_random.uniform(.15, 1.15)
        bearing = self.np_random.uniform(-np.pi, np.pi)
        self.data.qpos[:3] = [radius*np.cos(bearing), radius*np.sin(bearing),
                             self.np_random.uniform(1.0, 2.6)]
        tilt = self.np_random.uniform(-.12, .12, 3)
        self.data.qpos[3:] = np.r_[1, tilt] / np.linalg.norm(np.r_[1, tilt])
        self.data.qvel[:3] = self.np_random.uniform(-.22, .22, 3)
        initial = (options or {}).get("initial")
        if initial is not None:
            self.data.qpos[:3] = [initial[axis] for axis in ("x", "y", "z")]
            self.data.qvel[:3] = [initial[axis] for axis in ("vx", "vy", "vz")]
            mujoco.mju_euler2Quat(
                self.data.qpos[3:],
                np.radians([initial[axis] for axis in ("roll", "pitch", "yaw")]),
                "xyz",
            )
            if np.linalg.norm(self.data.qpos[:2]) >= 3:
                raise ValueError("Start within 3 m of the center of the test range.")
        mujoco.mj_forward(self.model, self.data)
        if initial is not None and self.data.ncon:
            raise ValueError("The starting pose touches the terrain. Raise the altitude or reduce the tilt.")
        self.steps = 0
        self.previous = self.potential()
        return self.observe(), {}

    def potential(self):
        x, y, z = self.data.qpos[:3]
        velocity = self.data.qvel[:3]
        upright = self.data.xmat[1, 8]
        return -4 * np.hypot(x, y) - 3 * abs(z - .395) - 1.6 * np.linalg.norm(velocity) - 9 * (1 - upright)

    def step(self, action):
        throttle, *moments = np.clip(action, -1, 1)
        thrust = self.mass * GRAVITY * (1 + throttle)
        outcome = None
        contact_event = None
        for _ in range(DECIMATION):
            rotation = self.data.xmat[1].reshape((3, 3))
            self.data.xfrc_applied[1, :3] = rotation[:, 2] * thrust
            # Damped body-rate commands approximate an attitude actuator. MuJoCo
            # still integrates the resulting forces and all six degrees of freedom.
            body_rates = self.data.qvel[3:]
            torque = np.array(moments) * [.24, .24, .16] - .29 * body_rates
            self.data.xfrc_applied[1, 3:] = rotation @ torque
            incoming = self.data.qvel[:3].copy()
            mujoco.mj_step(self.model, self.data)
            if self.data.ncon:
                hull_hit = any(self.hull in contact.geom for contact in self.data.contact)
                contact = self.data.contact[0]
                speed = float(np.linalg.norm(incoming[:2]))
                if hull_hit:
                    reason = "The hull struck the terrain."
                    contact = next(c for c in self.data.contact if self.hull in c.geom)
                elif speed > .55 or not -.75 <= incoming[2] <= .15:
                    reason = "The lander hit the terrain outside its approach speed limits."
                elif self.data.xmat[1, 8] <= .96 or np.linalg.norm(self.data.qvel[3:]) >= .65:
                    reason = "The lander was tilted or rotating too quickly at contact."
                else:
                    reason = None
                if reason:
                    outcome = "Crash landing"
                elif np.linalg.norm(self.data.qpos[:2]) > PAD - .45:
                    outcome = "Off-pad touchdown"
                    reason = "The lander touched down outside the pad safety margin."
                else:
                    outcome = "Landed"
                contact_event = dict(point=contact.pos.tolist(), vertical_speed=float(incoming[2]),
                                     horizontal_speed=speed, reason=reason)
                break
        self.steps += 1
        if outcome is None:
            if np.linalg.norm(self.data.qpos[:2]) > 3 or self.data.qpos[2] > 4:
                outcome = "Out of bounds"
            elif self.data.xmat[1, 8] < .5:
                outcome = "Unstable attitude"
        terminated = outcome is not None
        truncated = self.steps >= STEP_LIMIT and not terminated
        potential = self.potential()
        x, y, z = self.data.qpos[:3]
        velocity = self.data.qvel[:3]
        target_descent = -np.clip((z - .395) * .66, .22, .7)
        guidance_cost = (.13 * abs(velocity[2] - target_descent) + .13 * np.hypot(x, y)
                         + .27 * (1 - self.data.xmat[1, 8]))
        reward = potential - self.previous - .07 - guidance_cost - .018 * float(np.dot(action[1:], action[1:]))
        self.previous = potential
        reward += 40 if outcome == "Landed" else -25 if terminated else -10 if truncated else 0
        return self.observe(), float(reward), terminated, truncated, {
            "outcome": outcome or ("Time limit" if truncated else None),
            "contact": contact_event,
        }

    def frame(self):
        return {"step": self.steps, "position": self.data.qpos[:3].tolist(),
                "rotation": self.data.qpos[3:].tolist(), "velocity": self.data.qvel[:3].tolist()}


def terrain_model(height):
    if height is None:
        return XML, -.22, .55
    base = float(height.min()) - .01
    relief = float(height.max()) - base + .01
    xml = XML.replace('size="8 8 .55 .4"', f'size="8 8 {relief} .4"')
    return xml.replace('pos="0 0 -.22"', f'pos="0 0 {base}"'), base, relief


def moon_episode(seed, policy=None, record=False, initial=None, height=None):
    with closing(MoonLander(height)) as env:
        observation, _ = env.reset(seed=seed, options={"initial": initial})
        env.action_space.seed(seed)
        frames = [dict(env.frame(), reward=0, throttle=None)] if record else []
        total = 0.0
        while True:
            action = env.action_space.sample() if policy is None else policy(observation)
            observation, reward, ended, timed_out, info = env.step(action)
            total += reward
            if record:
                frames.append(dict(env.frame(), reward=total, throttle=float(action[0])))
            if ended or timed_out:
                return dict(environment=MOON, seed=seed, steps=env.steps, reward=total,
                            outcome=info["outcome"], contact=info["contact"],
                            fps=env.metadata["render_fps"], frames=frames)
