"""HTTP entry points for training and replaying the 3D benchmark."""
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, FiniteFloat, TypeAdapter

from . import store
from .evaluation import run_evaluation
from .models import policy
from .moon_actor import actor_policy
from .moon import GRID, MOON, PAD, SIZE, moon_episode, surface
from .training import job

router = APIRouter(prefix="/api/moon")
WEIGHTS = Path(__file__).with_name("moon_data") / "policy.json"


class Flight(BaseModel):
    seed: int = Field(default=1000, ge=0, le=2**31-1)
    model: UUID | Literal["published"] | None = None


class Evaluation(Flight):
    count: int = Field(default=20, ge=1, le=100)


class Training(BaseModel):
    seed: int = Field(default=11, ge=0, le=2**31-1)
    steps: int = Field(default=196608, ge=256, le=1048576, multiple_of=256)


@lru_cache(maxsize=1)
def published():
    payload = json.loads(WEIGHTS.read_text())
    return payload["training"], payload["demo_seed"], actor_policy(payload["layers"])


Vector = Annotated[list[FiniteFloat], Field(min_length=3, max_length=3)]


class Pose(BaseModel):
    step: int = Field(ge=0)
    position: Vector
    velocity: Vector
    rotation: Annotated[list[FiniteFloat], Field(min_length=4, max_length=4)]
    reward: FiniteFloat
    throttle: FiniteFloat | None


poses = TypeAdapter(Annotated[list[Pose], Field(min_length=2)])

def resolve(identifier):
    if identifier == "published":
        if not WEIGHTS.exists():
            raise HTTPException(404, "The bundled 3D policy is unavailable.")
        return published()[2]
    return policy(identifier, MOON)


@router.get("/scene")
def scene():
    training, demo_seed, _ = published() if WEIGHTS.exists() else (None, None, None)
    return {"size": SIZE, "grid": GRID, "pad": PAD, "height": surface().ravel().tolist(),
            "published": training, "demo_seed": demo_seed}


@router.post("/train", status_code=202)
def train(config: Training):
    try:
        return {"id": job.start(config.model_dump(), MOON)}
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/simulate")
def simulate(config: Flight):
    agent = resolve(config.model)
    run = store.create("simulation", "PPO" if agent else "Random", config.model_dump(mode="json"), MOON)
    result = moon_episode(config.seed, agent, record=True)
    frames = result.pop("frames")
    path = store.root() / (run["id"] + ".moon.json")
    path.write_text(json.dumps(frames, allow_nan=False))
    run.update(result, status="completed")
    store.save(run)
    return dict(run, frames=frames)


@router.get("/replay/{identifier}")
def replay(identifier: UUID):
    path = store.root() / f"{identifier}.moon.json"
    try:
        frames = poses.validate_json(path.read_bytes())
        if any(i != frame.step for i, frame in enumerate(frames)):
            raise ValueError("Invalid step order")
        return frames
    except FileNotFoundError as exc:
        raise HTTPException(404, "3D recording unavailable.") from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(422, "3D recording unreadable.") from exc


@router.post("/evaluate")
def evaluate(config: Evaluation):
    return run_evaluation(config.model_dump(mode="json"), MOON, resolve)
