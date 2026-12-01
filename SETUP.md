# Setup and verification

Follow the two-terminal setup in [README](README.md). Use a single Uvicorn worker. Vite proxies requests and WebSocket connections under /api to port 8000. The API schema is served at http://127.0.0.1:8000/docs.

The default data directory is data/ relative to the backend working directory. Set LUNAR_DATA before starting the backend to choose another directory. Back up this directory as a unit while the backend is stopped to retain the database, checkpoints and replays.

Run the backend checks from the project root.

```sh
SDL_VIDEODRIVER=dummy uv run python -m pytest -q
```

Run the frontend checks from frontend/.

```sh
npm ci
npm test
npm run build
```

If Box2D fails to import, sync the locked environment with Python 3.11 and launch the backend through uv. For headless rendering, set SDL_VIDEODRIVER=dummy before starting Uvicorn. If the dashboard reports a disconnected backend, check the Uvicorn terminal and confirm port 8000 matches the Vite proxy. If a checkpoint is unavailable or fails validation, restore it from a backup or train a fresh model.
