"""Jupyter Server Proxy entry point for a per-session native workstation."""
import sys


def setup():
    return {
        "command": [sys.executable, "-m", "uvicorn", "lunar.workstation_server:app",
                    "--app-dir", "/home/jovyan", "--host", "127.0.0.1", "--port", "{port}"],
        "timeout": 120,
        "launcher_entry": {"title": "LunarLand AI"},
    }
