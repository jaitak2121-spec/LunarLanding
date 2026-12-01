"""Evaluate a fixed policy on successive, independently reset environment seeds."""
import statistics
from time import monotonic

import numpy as np

from . import store
from .models import policy
from .simulation import episode


def run_evaluation(config):
    agent = policy(config["model"])
    run = store.create("evaluation", "PPO" if agent else "Random", config)
    started = monotonic()
    scores = [episode(config["seed"] + offset, agent)["reward"] for offset in range(config["count"])]
    run.update(status="completed", scores=scores, mean=statistics.mean(scores),
               sd=statistics.stdev(scores) if len(scores) > 1 else None,
               seconds=monotonic() - started)
    if len(scores) >= 10:
        rng = np.random.default_rng(config["seed"])
        means = rng.choice(scores, size=(2000, len(scores)), replace=True).mean(axis=1)
        run["mean_ci95"] = np.percentile(means, [2.5, 97.5]).tolist()
    return store.save(run)
