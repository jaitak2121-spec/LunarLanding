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
        return [json.loads(row[0]) for row in db.execute(
            "SELECT body FROM records ORDER BY json_extract(body,'$.created') DESC")]


def create(kind, algorithm, config):
    revision = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True)
    return dict(id=str(uuid4()), created=datetime.now(timezone.utc).isoformat(),
                kind=kind, algorithm=algorithm, config=config, environment=ENV,
                revision=revision.stdout.strip() or None, hardware=platform.platform(),
                versions={p: version(p) for p in ("gymnasium","stable-baselines3","torch","numpy","box2d")},
                status="running")
