# LunarLand AI

A local reinforcement learning workstation for studying how a policy learns to land in Gymnasium’s two-dimensional LunarLander benchmark. Run the simulator with a random policy, train a PPO policy, and evaluate both on the same initial states.

![Simulation laboratory showing the live Gymnasium viewport and observed lander state](examples/workstation.png)

The 3D viewport supports drag-to-orbit, zoom, and a camera that follows the lander. Switch **View mode** to **Native 2D** to see the benchmark's own renderer. Older recordings open in Native 2D.

## Where the data comes from

Each run starts a fresh instance of Gymnasium’s discrete LunarLander-v3. Box2D advances the simulated lander. Gymnasium returns eight observation values, a reward and termination flags for every action. The backend sums the rewards and captures the environment’s own rendered image every fourth step and at the end. The screenshot above shows a random policy episode in the workstation. All observations describe a simplified educational environment. [Gymnasium benchmark specification](https://gymnasium.farama.org/environments/box2d/lunar_lander/)

During training, Stable-Baselines3’s Monitor records the return for each completed episode. Evaluation reloads the saved weights, selects deterministic actions and records one total return per evaluation seed. The random baseline uses the environment’s seeded action sampler. The dashboard reads local SQLite records. The example export contains measurements from three short training runs and four evaluations. Two longer training runs are documented in the experiment report. [Stable-Baselines3 PPO documentation](https://stable-baselines3.readthedocs.io/en/stable/modules/ppo.html) · [Recorded example data](examples/experiment-records.json)

## Run locally

Install uv and Node.js 22.12+ or 24. From the project root, start the Python API in one terminal.

```sh
uv sync --locked --python 3.11
uv run uvicorn lunar.api:app --port 8000
```

In a second terminal, start the React workstation.

```sh
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite. To run a complete episode without the frontend, use `uv run python -m lunar.simulation --seed 42`.

## First experiment

1. Open **Simulation laboratory**, select Random baseline and run an episode. Pause to inspect its observation vector. Completed runs appear in Saved replay.
2. Open **Training laboratory**, choose a seed and a budget divisible by 256, and start a job. Observe completed episode returns and their rolling mean. The Python worker keeps training when you leave the page.
3. Open **Model library** to inspect a validated checkpoint. Select it in **Experiment comparison**, choose a fresh seed and evaluate. Repeat with the random policy using the same seed and episode count.
4. Open **Research center** to export metadata and results. Use independent training seeds before drawing conclusions about PPO.

## Project guide

| Location | Purpose |
| --- | --- |
| lunar/simulation.py | Gymnasium environment, policy actions, rendering and episode outcomes |
| lunar/training.py | Stable-Baselines3 PPO, PyTorch and training callbacks |
| lunar/api.py and lunar/store.py | FastAPI, WebSockets, SQLite experiment records and exports |
| lunar/models.py | Load, checksum and validate policy checkpoints |
| lunar/report.py | Optional pandas and Matplotlib plot of exported evaluation episodes |
| frontend/src | React, TypeScript, Tailwind, shadcn/ui, Lucide, Recharts and Three.js workstation |
| tests and frontend/src/metrics.test.tsx | Simulation, API, lifecycle and display checks |
| frontend/e2e | Chromium end-to-end test using a temporary experiment database |
| examples | Workstation screenshot, simulation frame and measured experiment records |

This single-user application uses one CPU training worker. For training seed 11, increasing the budget from 8,192 to 524,288 interactions raised mean return from −922.12 to 70.34 points on 12 matched evaluation seeds. The final model landed on evaluation seed 1000. Testing the larger budgets across independent training seeds remains an open question. [Setup](SETUP.md) · [Architecture](ARCHITECTURE.md) · [Experiments](EXPERIMENTS.md) · [Research](RESEARCH.md) · [Limitations](LIMITATIONS.md) · [Contributing](CONTRIBUTING.md)
