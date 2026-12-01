"""Build a simulator-only imitation warm start before PPO updates."""
import numpy as np
import torch

from .moon import GRAVITY, MoonLander


def demonstration_action(env):
    position = env.data.qpos[:3]
    velocity = env.data.qvel[:3]
    rotation = env.data.xmat[1].reshape(3, 3)
    horizontal_acceleration = -.65 * position[:2] - 1.7 * velocity[:2]
    descent = -np.clip((position[2] - .395) * .55, .20, .55)
    descent *= np.clip(1 - .66 * np.linalg.norm(position[:2]), .20, 1)
    vertical_acceleration = GRAVITY + 2.25 * (descent - velocity[2])
    thrust_direction = np.r_[horizontal_acceleration, max(.2, vertical_acceleration)]
    thrust_direction /= np.linalg.norm(thrust_direction)
    attitude_error = rotation.T @ np.cross(rotation[:, 2], thrust_direction)
    rates = 10 * attitude_error - 2.2 * env.data.qvel[3:]
    throttle = vertical_acceleration / (max(.6, rotation[2, 2]) * GRAVITY) - 1
    return np.clip(np.r_[throttle, rates], -1, 1).astype(np.float32)


def warm_start(model, seed, cancel):
    rng = np.random.default_rng(seed)
    env = MoonLander()
    observations, actions = [], []
    try:
        for _ in range(80):
            obs, _ = env.reset(seed=int(rng.integers(1_000_000, 2**31 - 1)))
            while not cancel.is_set():
                action = demonstration_action(env)
                observations.append(obs)
                actions.append(action)
                behavior = np.clip(action + rng.normal(0, .10, size=4), -1, 1)
                obs, _, ended, limited, _ = env.step(behavior)
                if ended or limited:
                    break
            if cancel.is_set():
                return len(actions)
    finally:
        env.close()

    obs = torch.from_numpy(np.array(observations))
    targets = torch.from_numpy(np.array(actions))
    policy = model.policy
    optimizer = torch.optim.Adam(policy.parameters(), lr=.002)
    for _ in range(25):
        order = rng.permutation(len(obs))
        for start in range(0, len(order), 128):
            if cancel.is_set():
                return len(actions)
            indices = order[start:start + 128]
            means = policy.action_net(policy.mlp_extractor.forward_actor(obs[indices]))
            loss = torch.nn.functional.mse_loss(means, targets[indices])
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
    return len(actions)
