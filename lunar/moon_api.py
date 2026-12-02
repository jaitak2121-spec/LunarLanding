"""HTTP entry points for training and replaying the 3D benchmark."""
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

import numpy as np

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, TypeAdapter

from . import store
from .evaluation import run_evaluation
from .models import policy
from .moon_actor import actor_policy
from .moon import GRID, MOON, PAD, SIZE, moon_episode, surface
from .moon_sites import site_catalog, site_terrain
from .training import job

router = APIRouter(prefix="/api/moon")
WEIGHTS = Path(__file__).with_name("moon_data") / "policy.json"


class PolicyInput(BaseModel):
    seed: int = Field(default=1000, ge=0, le=2**31-1)
    model: UUID | Literal["published"] | None = None


class InitialConditions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    x: FiniteFloat = Field(default=0, ge=-2.9, le=2.9)
    y: FiniteFloat = Field(default=0, ge=-2.9, le=2.9)
    z: FiniteFloat = Field(default=1.5, ge=.45, le=3.8)
    vx: FiniteFloat = Field(default=0, ge=-2, le=2)
    vy: FiniteFloat = Field(default=0, ge=-2, le=2)
    vz: FiniteFloat = Field(default=0, ge=-2, le=2)
    roll: FiniteFloat = Field(default=0, ge=-25, le=25)
    pitch: FiniteFloat = Field(default=0, ge=-25, le=25)
    yaw: FiniteFloat = Field(default=0, ge=-180, le=180)


class FixedControls(BaseModel):
    throttle: FiniteFloat = Field(default=.5, ge=0, le=1)
    roll: FiniteFloat = Field(default=0, ge=-1, le=1)
    pitch: FiniteFloat = Field(default=0, ge=-1, le=1)
    yaw: FiniteFloat = Field(default=0, ge=-1, le=1)

    def action(self):
        return np.array([2*self.throttle - 1, self.roll, self.pitch, self.yaw], dtype=np.float32)


class Flight(PolicyInput):
    model: UUID | Literal["published", "fixed"] | None = None
    site: str | None = None
    initial: InitialConditions | None = None
    controls: FixedControls = Field(default_factory=FixedControls)


class Evaluation(PolicyInput):
    count: int = Field(default=20, ge=1, le=100)


def scenarios(demo_seed, site=None):
    if site:
        examples = [
            ("landing", "Landed", Flight(site=site, model="fixed",
                                       initial=InitialConditions(z=1.2, vz=-.28))),
            ("crash", "Crash landing", Flight(site=site, model="fixed",
                                             initial=InitialConditions(z=1.8, vz=-1.2),
                                             controls=FixedControls(throttle=0))),
        ]
        return scenario_data(examples)
    fixed = dict(seed=42, model="fixed")
    examples = [
        ("crash", "Crash landing", Flight(seed=42)),
        ("off-pad", "Off-pad touchdown", Flight(
            **fixed, initial=InitialConditions(x=1.15, z=.68), controls=FixedControls(throttle=.39))),
        ("boundary", "Out of bounds", Flight(
            **fixed, initial=InitialConditions(x=1.45, z=2.3, vx=.85))),
        ("attitude", "Unstable attitude", Flight(
            **fixed, initial=InitialConditions(z=2.8, roll=20), controls=FixedControls(roll=1))),
        ("timeout", "Time limit", Flight(**fixed, initial=InitialConditions(z=1.5))),
    ]
    if demo_seed is not None:
        examples.insert(0, ("landing", "Landed", Flight(seed=demo_seed, model="published")))
    return scenario_data(examples)


def scenario_data(examples):
    return [{"id": identifier, "outcome": outcome, "config": flight.model_dump(mode="json")}
            for identifier, outcome, flight in examples]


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


def resolve_site(site):
    try:
        return site_terrain(site, SIZE, GRID)
    except FileNotFoundError as exc:
        raise HTTPException(503, "The NASA terrain bundle is unavailable.") from exc
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get("/scene")
def scene(site: str | None = None):
    training, demo_seed, _ = published() if WEIGHTS.exists() else (None, None, None)
    height, region = resolve_site(site) if site is not None else (surface(), None)
    return {"size": SIZE, "grid": GRID, "pad": PAD, "height": height.ravel().tolist(),
            "site": site, "sites": site_catalog(), "region": region,
            "published": training, "demo_seed": demo_seed, "scenarios": scenarios(demo_seed, site),
            "initial_defaults": InitialConditions().model_dump(), "control_defaults": FixedControls().model_dump()}


@router.post("/train", status_code=202)
def train(config: Training):
    try:
        return {"id": job.start(config.model_dump(), MOON)}
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/simulate")
def simulate(config: Flight):
    height = resolve_site(config.site)[0] if config.site is not None else None
    if config.model == "fixed":
        action = config.controls.action()
        agent = lambda _: action
        algorithm = "Fixed controls"
    else:
        agent = resolve(config.model)
        algorithm = "PPO" if agent else "Random"
    run = store.create("simulation", algorithm, config.model_dump(mode="json"), MOON)
    try:
        result = moon_episode(config.seed, agent, record=True,
                              initial=config.initial.model_dump() if config.initial else None,
                              height=height)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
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
