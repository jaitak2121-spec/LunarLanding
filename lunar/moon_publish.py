"""Export an SB3 3D actor and measure it against the random baseline.

Usage: LUNAR_DATA=path uv run python -m lunar.moon_publish CHECKPOINT_ID
"""
import argparse
import hashlib
import json
import statistics
from pathlib import Path

import numpy as np
import torch
from stable_baselines3 import PPO

from . import store
from .models import available
from .moon import MOON, MoonLander, moon_episode
from .moon_api import WEIGHTS
from .moon_actor import actor_policy


def export(identifier):
    record = next((run for run in store.records() if run["id"] == identifier), None)
    if not record or record["environment"] != MOON or not available(record):
        raise ValueError("Choose a validated checkpoint for MoonLander3D.")
    torch.set_num_threads(1)
    model = PPO.load(store.root() / record["checkpoint"], device="cpu")
    actor = list(model.policy.mlp_extractor.policy_net)
    if len(actor) != 4 or any(not isinstance(actor[i], torch.nn.Tanh) for i in (1, 3)):
        raise ValueError("Expected the benchmark's two-layer tanh PPO actor.")

    layers = [
        {"weight": layer.weight.detach().tolist(), "bias": layer.bias.detach().tolist()}
        for layer in (actor[0], actor[2], model.policy.action_net)
    ]

    deployed_policy = actor_policy(layers)
    probe = MoonLander()
    for seed in range(32):
        obs, _ = probe.reset(seed=seed)
        np.testing.assert_allclose(deployed_policy(obs), model.predict(obs, deterministic=True)[0], atol=2e-6)
    probe.close()

    start, count = 3000, 50
    ppo = [moon_episode(seed, deployed_policy) for seed in range(start, start+count)]
    baseline = [moon_episode(seed) for seed in range(start, start+count)]
    successes = [episode for episode in ppo if episode["outcome"] == "Landed"]
    if not successes:
        raise ValueError("This checkpoint recorded no landing on the evaluation seeds.")
    training = {name: record[name] for name in ("id", "steps", "seconds", "config", "versions", "sha256")}
    training["environment_sha256"] = hashlib.sha256(Path(__file__).with_name("moon.py").read_bytes()).hexdigest()
    payload = {"training": training, "demo_seed": successes[0]["seed"], "layers": layers}
    WEIGHTS.parent.mkdir(exist_ok=True)
    WEIGHTS.write_text(json.dumps(payload, separators=(",", ":")) + "\n")

    report = {"training": training, "first_seed": start, "count": count, "demo": successes[0]}
    for name, episodes in [("ppo", ppo), ("random", baseline)]:
        report[name] = {"mean": statistics.mean(result["reward"] for result in episodes),
                        "landings": sum(result["outcome"] == "Landed" for result in episodes),
                        "episodes": [{key: result[key] for key in ("seed", "reward", "outcome", "steps")}
                                     for result in episodes]}
    destination = Path(__file__).parent.parent / "examples" / "moon-3d-study.json"
    destination.write_text(json.dumps(report, indent=2) + "\n")
    print("PPO:", report["ppo"]["landings"], "/", count, "landings;", "random:", report["random"]["landings"])
    print("Demonstration seed:", payload["demo_seed"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkpoint")
    export(parser.parse_args().checkpoint)
