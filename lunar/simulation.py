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


def trajectory(seed, policy=None, render=False):
    with closing(gym.make(ENV, render_mode="rgb_array" if render else None)) as env:
        observation, _ = env.reset(seed=seed)
        env.action_space.seed(seed)
        total = 0.0
        steps = 0

        def record(action):
            return dict(step=steps, observation=observation.tolist(),
                        reward=total, action=action, image=snapshot(env))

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
        yield dict(environment=ENV, seed=seed, steps=steps, reward=total,
                    outcome=outcome, fps=env.metadata["render_fps"])


def episode(seed, policy=None, render=False):
    *frames, summary = trajectory(seed, policy, render)
    return dict(summary, frames=frames)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    print(json.dumps(episode(parser.parse_args().seed)))
