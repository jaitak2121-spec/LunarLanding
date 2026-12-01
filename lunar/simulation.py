"""Run the discrete Gymnasium benchmark and optionally record its native renderer."""
import argparse
import base64
import io
import json
from contextlib import closing

import gymnasium as gym
from PIL import Image

ENV = "LunarLander-v3"


def snapshot(env):
    image = Image.fromarray(env.render())
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=70)
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def scene_geometry(lander):
    """Read the surface used to build the benchmark's Box2D edges and native sky."""
    from gymnasium.envs.box2d.lunar_lander import SCALE, VIEWPORT_H, VIEWPORT_W

    surface = [segment[0] for segment in lander.sky_polys]
    surface.append(lander.sky_polys[-1][1])
    return dict(width=VIEWPORT_W / SCALE, height=VIEWPORT_H / SCALE,
                terrain=[[float(x), float(y)] for x, y in surface],
                pad=[[lander.helipad_x1, lander.helipad_y], [lander.helipad_x2, lander.helipad_y]])


def world_polygon(body):
    """Apply the same transform as Gymnasium's renderer, before conversion to pixels."""
    fixture = body.fixtures[0]
    return [list(body.transform * vertex) for vertex in fixture.shape.vertices]


def trajectory(seed, policy=None, render=False):
    with closing(gym.make(ENV, render_mode="rgb_array" if render else None)) as env:
        observation, _ = env.reset(seed=seed)
        env.action_space.seed(seed)
        total = 0.0
        steps = 0

        def record(action):
            lander = env.unwrapped
            geometry = dict(hull=world_polygon(lander.lander),
                            legs=[world_polygon(leg) for leg in lander.legs])
            frame = dict(step=steps, observation=observation.tolist(), reward=total,
                         action=action, image=snapshot(env), geometry=geometry)
            if steps == 0:
                frame["scene"] = scene_geometry(lander)
            return frame

        if render:
            yield record(None)
        while True:
            action = env.action_space.sample() if policy is None else policy(observation)
            observation, reward, terminated, truncated, _ = env.step(int(action))
            steps += 1
            total += float(reward)
            if render and (steps % 4 == 0 or terminated or truncated):
                yield record(int(action))
            if terminated or truncated:
                break
        outcome = "Time limit" if truncated else "Landed" if reward == 100 else "Failed"
        if truncated:
            reason = "step_limit"
        elif outcome == "Landed":
            reason = "settled"
        elif env.unwrapped.game_over:
            reason = "terrain_impact"
        elif abs(observation[0]) >= 1:
            reason = "range_exit"
        else:
            reason = None
        yield dict(environment=ENV, seed=seed, steps=steps, reward=total,
                    outcome=outcome, end_reason=reason, fps=env.metadata["render_fps"])


def episode(seed, policy=None, render=False):
    *frames, summary = trajectory(seed, policy, render)
    return dict(summary, frames=frames)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    print(json.dumps(episode(parser.parse_args().seed)))
