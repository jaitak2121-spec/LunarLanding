import asyncio
import csv
import io
import json
import statistics
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from pydantic import BaseModel, Field
from stable_baselines3 import PPO

from . import store
from .simulation import episode
from .training import job


@asynccontextmanager
async def lifespan(app):
    for run in store.records():
        if run["status"] == "running":
            run.update(status="interrupted")
            store.save(run)
    yield
    job.stop.set()
    if job.thread:
        job.thread.join()


app = FastAPI(title="LunarLand AI", lifespan=lifespan)


class Simulation(BaseModel):
    seed: int = Field(default=42, ge=0, le=2**31-1)
    model: UUID | None = None


class Training(BaseModel):
    seed: int = Field(default=42, ge=0, le=2**31-1)
    steps: int = Field(default=8192, ge=256, le=1048576, multiple_of=256)


class Evaluation(Simulation):
    count: int = Field(default=5, ge=1, le=100)


def policy(model):
    if model is None:
        return None
    path = store.root() / f"{model}.zip"
    if not path.is_file():
        raise HTTPException(404, "Checkpoint unavailable. Select an existing model.")
    try:
        agent = PPO.load(path, device="cpu")
    except Exception as exc:
        raise HTTPException(422, "Checkpoint could not be loaded.") from exc
    return lambda obs: agent.predict(obs, deterministic=True)[0]


@app.get("/api/runs")
def runs():
    return store.records()


@app.post("/api/simulate")
def simulate(config: Simulation):
    agent = policy(config.model)
    run = store.create("simulation", "PPO" if agent else "Random", config.model_dump(mode="json"))
    result = episode(config.seed, agent, render=True)
    frames = result.pop("frames")
    path = store.root() / (run["id"] + ".json")
    path.write_text(json.dumps(frames))
    run.update(result, status="completed")
    store.save(run)
    return dict(run, frames=frames)


@app.get("/api/replay/{identifier}")
def replay(identifier: UUID):
    path = store.root() / f"{identifier}.json"
    if not path.exists():
        raise HTTPException(404, "Replay is missing.")
    return json.loads(path.read_text())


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
    agent = policy(config.model)
    run = store.create("evaluation", "PPO" if agent else "Random", config.model_dump(mode="json"))
    scores = [episode(config.seed+i, agent)["reward"] for i in range(config.count)]
    run.update(status="completed", scores=scores, mean=statistics.mean(scores),
               sd=statistics.stdev(scores) if len(scores)>1 else None)
    return store.save(run)


@app.delete("/api/models/{identifier}")
def delete(identifier: UUID):
    for run in store.records():
        if run["id"] == str(identifier) and run.get("checkpoint"):
            (store.root() / run["checkpoint"]).unlink(missing_ok=True)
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
