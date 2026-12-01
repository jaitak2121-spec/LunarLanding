"""Manage locally trained checkpoints and check their integrity before use."""
import hashlib
import os
from functools import lru_cache
from uuid import UUID

from fastapi import HTTPException
from stable_baselines3 import PPO

from . import store
from .simulation import ENV


def save_weights(model, run):
    path = store.root() / f"{run['id']}.zip"
    temporary = path.with_suffix(".pending.zip")
    try:
        model.save(temporary)
        PPO.load(temporary, device="cpu")
        digest = hashlib.sha256(temporary.read_bytes()).hexdigest()
        os.replace(temporary, path)
        run.update(checkpoint=path.name, bytes=path.stat().st_size, sha256=digest)
    finally:
        temporary.unlink(missing_ok=True)


@lru_cache(maxsize=256)
def _validated(path, size, changed_ns, expected_digest):
    if expected_digest:
        return hashlib.sha256(path.read_bytes()).hexdigest() == expected_digest
    # Early records predate checksums. Validate those with the original loader.
    PPO.load(path, device="cpu")
    return True


def available(run):
    try:
        name = f"{UUID(run['id'])}.zip"
        if run.get("checkpoint") != name:
            return False
        path = store.root() / name
        stat = path.stat()
        return stat.st_size == run["bytes"] and _validated(
            path, stat.st_size, stat.st_ctime_ns, run.get("sha256"))
    except Exception:
        return False


def policy(identifier, environment=ENV):
    if identifier is None:
        return None
    record = next((r for r in store.records() if r["id"] == str(identifier)), {})
    if not available(record):
        raise HTTPException(404, "Checkpoint missing or damaged. Restore a backup or select another model.")
    if record.get("environment") != environment:
        raise HTTPException(422, "Choose a checkpoint trained for this benchmark.")
    try:
        agent = PPO.load(store.root() / record["checkpoint"], device="cpu")
    except Exception as exc:
        raise HTTPException(422, "Checkpoint unreadable. Restore a backup or retrain.") from exc
    return lambda observation: agent.predict(observation, deterministic=True)[0]
