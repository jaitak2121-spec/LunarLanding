"""Serve bundled recordings and recover geometry for reproducible local replays."""
import gzip
import json
from contextlib import closing
from importlib.metadata import version
from pathlib import Path

from fastapi import APIRouter, HTTPException

from . import store
from .models import policy
from .simulation import ENV, trajectory

router = APIRouter(prefix="/api/showcase")
BUNDLE = Path(__file__).with_name("showcase_data")


@router.get("")
def showcase():
    return json.loads((BUNDLE / "index.json").read_text())


@router.get("/{identifier}")
def example_frames(identifier: str):
    if not any(record["id"] == identifier for record in showcase()):
        raise HTTPException(404, "Unknown showcase episode.")
    with gzip.open(BUNDLE / f"{identifier}.json.gz", "rt", encoding="utf-8") as recording:
        return json.load(recording)


def recover_geometry(identifier, frames):
    """Supplement legacy frames only when a deterministic rerun reproduces the saved evidence."""
    if frames[0].get("scene") or any("geometry" in frame for frame in frames):
        return frames
    run = next((r for r in store.records() if r["id"] == str(identifier)), None)
    if not run or run.get("environment") != ENV or run["status"] != "completed":
        return frames
    config = run["config"]
    if run["algorithm"] != ("PPO" if config.get("model") else "Random"):
        return frames
    if any(run["versions"].get(package) != version(package) for package in ("gymnasium", "box2d", "numpy")):
        return frames
    try:
        agent = policy(config.get("model"))
        with closing(trajectory(config["seed"], agent, render=True)) as rerun:
            recovered = []
            for saved in frames:
                measured = next(rerun)
                if any(saved[key] != measured.get(key) for key in ("step", "observation", "action", "reward")):
                    return frames
                recovered.append({**saved, "geometry": measured["geometry"]})
                if "scene" in measured:
                    recovered[-1]["scene"] = measured["scene"]
            terminal = next(rerun)
            if all(terminal.get(key) == run[key] for key in ("steps", "reward", "outcome", "fps")):
                return recovered
    except (HTTPException, StopIteration, KeyError, OSError, RuntimeError, ValueError):
        # The saved WebP frames remain usable even if the original policy or renderer is unavailable.
        pass
    return frames
