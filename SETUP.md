# Setup and verification

Follow the two-terminal setup in [README](README.md). Use a single Uvicorn worker. Vite proxies requests and WebSocket connections under /api to port 8000. The API schema is served at http://127.0.0.1:8000/docs.

On a new checkout, open **Dashboard → Recorded flights** and select **Watch landing** to verify the backend can serve a published replay. The bundled landing, failure and timeout are read-only recordings under `lunar/showcase_data/`. You can inspect them immediately. Generating new PPO episodes requires a checkpoint trained in your local workstation.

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

## Browser verification

To regenerate the five terrain windows from the native NASA GeoTIFF, run `uv run python -m lunar.moon_sites_build LDEM_80S_80MPP_ADJ.TIF`. To build the public simulator from its bundled windows, first run `uv run python -m lunar.moon_web_data` in the repository root. In `frontend/`, run `npm ci`, `npm run build:public -- --base=/LunarLanding/`, and `npx playwright test --config playwright.public.config.ts`. GitHub Pages serves the resulting `dist-public/` directory.

From frontend/, install the Chromium build used by Playwright and run the end-to-end test.

```sh
npx playwright install chromium
npm run test:e2e
```

The test builds the production frontend, serves it with Vite preview, and launches a real backend with a temporary data directory. It uses ports 15173 and 18083 and exercises live simulation, replay, training, model selection, evaluation, export and deletion. Keep these ports free. The ordinary development server can continue using its original ports.

## Plot an exported report

From the project root, render an evaluation figure using the optional pandas and Matplotlib dependencies.

```sh
uv run --locked --extra reports python -m lunar.report examples/experiment-records.json evaluation.png
```

Replace the input with the JSON file downloaded from the Research center or one of the bundled budget studies. Each marker represents one evaluation episode. The legend identifies its run and the horizontal axis identifies its seed.

Use **3D Moon laboratory** to load the MuJoCo test range. The locked Python environment includes MuJoCo. The browser needs WebGL for the 3D viewport. The bundled PPO actor works from a fresh checkout. Click **Fly 3D episode** to generate and save a trajectory, then use **Saved 3D replay** to load it again. The same page offers local retraining and evaluation.
