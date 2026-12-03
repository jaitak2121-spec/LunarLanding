"""Serve the built native workstation and its HTTP/WebSocket API from one origin."""
from pathlib import Path

from fastapi.staticfiles import StaticFiles

from .api import app

frontend = Path(__file__).resolve().parent.parent / "frontend" / "dist"
app.mount("/", StaticFiles(directory=frontend, html=True), name="workstation")
