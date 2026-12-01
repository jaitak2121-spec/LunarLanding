import json
import os
import platform
import sqlite3
import subprocess
from contextlib import closing
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from uuid import uuid4

from .records import Record
from .simulation import ENV


def root():
    path = Path(os.getenv("LUNAR_DATA", "data"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def connection():
    db = sqlite3.connect(root() / "experiments.sqlite")
    db.execute("CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, body TEXT NOT NULL)")
    return db


def save(record):
    with closing(connection()) as db, db:
        db.execute("INSERT OR REPLACE INTO records VALUES (?,?)",
                   (record["id"], json.dumps(record, allow_nan=False)))
    return record


def records():
    with closing(connection()) as db:
        result = []
        for identifier, body in db.execute("SELECT id, body FROM records"):
            try:
                record = json.loads(body)
                Record.model_validate(record)
                if record["id"] != identifier:
                    raise ValueError("Record ID mismatch")
            except (TypeError, ValueError):
                record = dict(id=identifier, kind="damaged record", status="unreadable",
                              algorithm="—", config={}, created="", versions={},
                              error="Restore this experiment from a database backup.")
            result.append(record)
        return sorted(result, key=lambda r: r["created"], reverse=True)


def create(kind, algorithm, config, environment=ENV):
    try:
        result = subprocess.run(["git", "rev-parse", "HEAD"], cwd=Path(__file__).resolve().parent,
                                capture_output=True, text=True)
        revision = result.stdout.strip() or None
    except OSError:
        revision = None
    return dict(id=str(uuid4()), created=datetime.now(timezone.utc).isoformat(),
                kind=kind, algorithm=algorithm, config=config, environment=environment,
                revision=revision, hardware=platform.platform(),
                versions={p: version(p) for p in ("gymnasium","stable-baselines3","torch","numpy", "box2d" if environment == ENV else "mujoco")},
                status="running")
