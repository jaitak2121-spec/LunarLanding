# Jupyter Server Proxy starts one loopback-only workstation inside the visitor's session.
c.ServerProxy.servers = {
    "workstation": {
        "command": ["python", "-m", "uvicorn", "lunar.workstation_server:app",
                    "--host", "127.0.0.1", "--port", "{port}"],
        "timeout": 120,
        "launcher_entry": {"title": "LunarLand AI"},
    }
}
