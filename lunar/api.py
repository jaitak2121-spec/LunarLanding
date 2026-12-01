import asyncio
import csv
import io
import json
import sqlite3
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response
from gymnasium.error import Error as EnvironmentError
from pydantic import BaseModel, Field
from .evaluation import run_evaluation
from .moon_api import router as moon_router
from .polar_api import router as polar_router
from .models import policy, available
from .records import replay_frames
from .replays import recover_geometry, router as showcase_router

from . import store
from .simulation import episode, trajectory
from .training import job


@asynccontextmanager
async def lifespan(app):
    for run in store.records():
        if run.get("status") == "running":
            run.update(status="interrupted")
            store.save(run)
    yield
    job.stop.set()
    if job.thread:
        job.thread.join()


app = FastAPI(title="LunarLand AI", lifespan=lifespan)
app.include_router(moon_router)
app.include_router(polar_router)
app.include_router(showcase_router)


@app.exception_handler(EnvironmentError)
async def environment_error(request, error):
    return JSONResponse(status_code=503, content={"detail":
        "Environment unavailable. Run uv sync --locked and check the Box2D installation."})


@app.exception_handler(sqlite3.Error)
@app.exception_handler(OSError)
@app.exception_handler(MemoryError)
async def resource_error(request, error):
    return JSONResponse(status_code=503, content={"detail":
        "Operation could not finish. Check free memory, disk space and data directory permissions. Restore a database backup if damaged."})


class Simulation(BaseModel):
    seed: int = Field(default=42, ge=0, le=2**31-1)
    model: UUID | None = None


class Training(BaseModel):
    seed: int = Field(default=42, ge=0, le=2**31-1)
    steps: int = Field(default=8192, ge=256, le=1048576, multiple_of=256)


class Evaluation(Simulation):
    count: int = Field(default=5, ge=1, le=100)


@app.get("/api/runs")
def runs():
    data = store.records()
    for run in data:
        if run.get("checkpoint"):
            if not available(run):
                run.pop("checkpoint")
    return data


@app.post("/api/simulate")
def simulate(config: Simulation):
    agent = policy(config.model)
    run = store.create("simulation", "PPO" if agent else "Random", config.model_dump(mode="json"))
    result = episode(config.seed, agent, render=True)
    frames = result.pop("frames")
    save_episode(run, result, frames)
    return dict(run, frames=frames)


def save_episode(run, result, frames):
    path = store.root() / (run["id"] + ".json")
    path.write_text(json.dumps(frames))
    run.update(result, status="completed")
    store.save(run)


@app.websocket("/api/live")
async def live(socket: WebSocket):
    await socket.accept()
    try:
        config = Simulation.model_validate(await socket.receive_json())
        agent = await asyncio.to_thread(policy, config.model)
        run = store.create("simulation", "PPO" if agent else "Random", config.model_dump(mode="json"))
        frames = []
        stream = trajectory(config.seed, agent, render=True)
        try:
            while True:
                item = next(stream)
                if "outcome" in item:
                    save_episode(run, item, frames)
                    await socket.send_json({"completed": run})
                    break
                frames.append(item)
                await socket.send_json({"frame": item})
                # One frame per acknowledgement lets the client pause the physics.
                if await socket.receive_text() != "next":
                    break
        finally:
            stream.close()
        await socket.close()
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        await socket.send_json({"error": f"{exc}. Check the seed, installed dependencies and available disk space."})
        await socket.close(code=1011)


@app.get("/api/replay/{identifier}")
def replay(identifier: UUID):
    path = store.root() / f"{identifier}.json"
    if not path.exists():
        raise HTTPException(404, "Replay is missing.")
    try:
        frames = replay_frames.validate_json(path.read_bytes())
        if frames[0].step != 0 or any(b.step <= a.step for a, b in zip(frames, frames[1:])):
            raise ValueError("Invalid replay chronology")
        return recover_geometry(identifier, [frame.model_dump() for frame in frames])
    except (OSError, ValueError) as exc:
        raise HTTPException(422, "Replay damaged. Restore a backup or rerun this seed.") from exc


@app.post("/api/train", status_code=202)
def train(config: Training):
    try:
        return {"id":job.start(config.model_dump())}
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


@app.post("/api/stop")
def stop():
    job.stop.set()
    return {"requested":True}


@app.post("/api/evaluate")
def evaluate(config: Evaluation):
    return run_evaluation(config.model_dump(mode="json"))


@app.delete("/api/models/{identifier}")
def delete(identifier: UUID):
    for run in store.records():
        if run["id"] == str(identifier) and run.get("checkpoint"):
            (store.root() / f"{identifier}.zip").unlink(missing_ok=True)
            run.pop("checkpoint")
            return store.save(run)
    raise HTTPException(404, "Model unavailable.")


@app.get("/api/export/{format}")
def export(format: str):
    data = runs()
    if format == "json":
        body = json.dumps(data, indent=2)
    elif format == "csv":
        buffer = io.StringIO()
        keys = sorted({key for run in data for key in run})
        writer = csv.DictWriter(buffer, fieldnames=keys)
        writer.writeheader()
        for run in data:
            writer.writerow({k:json.dumps(v) if isinstance(v,(dict,list)) else v for k,v in run.items()})
        body = buffer.getvalue()
    else:
        raise HTTPException(404)
    return Response(body, media_type="application/json" if format=="json" else "text/csv",
                    headers={"Content-Disposition":f'attachment; filename="experiments.{format}"'})


@app.websocket("/api/updates")
async def updates(socket: WebSocket):
    await socket.accept()
    try:
        while True:
            await socket.send_json(await asyncio.to_thread(runs))
            await asyncio.sleep(1)
    except WebSocketDisconnect:
        pass
