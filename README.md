# LunarLand AI

LunarLand AI is a reinforcement learning workstation for training a lunar lander and evaluating it on reproducible approaches. It includes a six-degree-of-freedom MuJoCo simulation and the discrete Gymnasium LunarLander benchmark.

![A PPO-controlled lander at touchdown in the 3D Moon laboratory](examples/moon-landing.png)

[Run the workstation](#run-locally) · [Try the demo](#try-the-demo) · [Read the experiment](EXPERIMENTS.md) · [Explore the architecture](ARCHITECTURE.md)

## Public workstation

[Open the public workstation](https://jaitak2121-spec.github.io/LunarLanding/). The 3D simulator opens first. Use the navigation to open the South Pole planner, original landing showcase, PPO training and evaluation, or experiment comparison. Existing public flights and their replay IDs use the same browser storage as earlier releases.

- **South Pole planner** provides the original atlas, map layers, site ranking, hourly geometry and CSV downloads.
- **Landing showcase** plays the original Gymnasium success, failure and time-limit recordings in 3D or native 2D. Scrub the timeline or inspect the recorded actions and rewards.
- **PPO training and evaluation** runs MuJoCo on your device in a background worker. Choose a site, first seed and episode count. Training fits a linear correction to the published actor using Gaussian exploration, a learned value baseline, generalized advantage estimates and PPO's clipped objective. Checkpoints are available under **Flight policy** in the 3D simulator. Evaluation measures the selected frozen policy or a random baseline on the chosen seeds.
- **Experiment comparison** plots the saved evaluations. Training and evaluation records live in this browser's IndexedDB, separately from the 3D flight replay history. Closing the tab ends an active job. Completed jobs survive a refresh.

The **Original Python workstation** launcher opens a separate, temporary Binder session with the complete native application, including the live Box2D environment, full Stable-Baselines3 training, model library and experiment export. The browser training tab uses the lightweight residual policy described above. Save native exports before ending the Binder session. The public simulator keeps its existing replays in the original tab.

## Plan a South Pole site visit

Watch the trained 3D PPO model fly the same approach over five different lunar surfaces. The browser loads the published actor weights and computes new thrust and attitude commands 20 times per simulated second. [Launch the South Pole flight simulator](https://jaitak2121-spec.github.io/LunarLanding/)

1. Leave **PPO approach** on **Standard approach**, then select **Fly PPO at all 5 sites**. The first flight plays immediately. Select a site's replay button to watch its descent. **Fly PPO here** runs just the selected site.
2. Select **Crash trial · fast, tilted approach** and fly again. The lander starts 2 m above the target datum with 15° roll, 0.9 m/s lateral speed and 1.5 m/s downward speed. The same actor attempts recovery. On a crash, the viewport marks first contact and the telemetry reports the reason and impact speeds.
3. Open **Saved 3D replay** to revisit any of the latest 20 flights in this browser. Use the timeline or 0.5× playback to inspect touchdown. For a custom trial, select **Published 3D PPO**, edit **Flight parameters**, and press **Fly 3D episode**.

The two preset starts are demonstrations. For a fixed-control comparison, use **Fly soft landing** or **Show crash landing**. **Site overview** shows the surrounding 5.12 km of terrain.

The simulator uses native 80 m LOLA elevation samples near Connecting Ridge, Shackleton Rim, de Gerlache Rim 1, Haworth and Nobile Rim 1. The 16 m flight area interpolates the measured surface at its original scale. Footpad-scale hazards remain unresolved. Each target uses the nearest sampled approach with a slope of 7° or less in a 3.2 km search around the reference point. The viewport shows the offset. A soft landing records first contact within the simulator’s speed, attitude and position limits. [NASA terrain product](https://pgda.gsfc.nasa.gov/products/90) · [NASA reference coordinates](https://ntrs.nasa.gov/citations/20250002845)

Open **South Pole planner** to compare five reference sites using NASA LOLA terrain and JPL Horizons. Inspect the relief and slope maps, choose a UTC date range, and compare sunlight and Earth visibility against each local skyline. Adjust the ranking weights or download hourly visibility estimates. [Study results and reproduction steps](POLAR-STUDY.md)

## Fly the 3D Moon benchmark

Open **3D Moon laboratory → Fly 3D episode**. The published policy and seed 3000 are selected by default. This run starts above a procedural cratered surface and saves a 3D replay after simulation. Drag the view to orbit, scrub the flight timeline, or replay the descent. Choose **Show crash landing** to run and save a seeded random-policy impact. The viewport marks the measured contact point and reports the approach speed. The same page supports training and evaluation.

The 3D test range integrates a free rigid body under 1.625 m/s² gravity with four foot contacts. The actor was initialized from 8,791 simulated demonstration steps and then refined by PPO. The selected checkpoint, after 65,536 PPO interactions, landed in **46 of 50** held-out episodes. The random baseline landed in **0 of 50** on the same seeds. This is a controlled first-contact landing metric. [Measured 3D results](examples/moon-3d-study.json) · [Physics implementation](lunar/moon.py) · [3D limitations](LIMITATIONS.md#3d-benchmark)

### Explore every flight outcome

In **3D Moon laboratory**, pick an entry under **Scenario preset**, then click **Fly 3D episode**. Completed episodes appear under **Saved 3D replay**. Open **Flight parameters** to edit the starting position, velocity, and attitude. Select **Fixed controls** to hold a throttle setting and roll, pitch, and yaw commands for the whole flight.

| Preset | What the simulation tests |
| --- | --- |
| Landed | The published PPO policy flies its seeded approach. |
| Crash landing | Random actions lead to a terrain impact outside the approach limits. |
| Off-pad touchdown | A gentle descent contacts the terrain beyond the pad safety margin. |
| Out of bounds | Lateral drift takes the lander beyond the test area. |
| Unstable attitude | A sustained roll command exceeds the attitude limit while airborne. |
| Time limit | Balanced thrust keeps an upright lander airborne for 200 steps. |

Scenario controls set the initial state and the commands sent to MuJoCo. The engine determines the outcome. The grayscale regolith texture, small rocks outside the test area, and lighting are visual details on the procedural terrain. Policy evaluation uses standard seeded starts.

## What you can do

- **Watch a decision unfold.** Run a seeded episode, pause to inspect the lander’s eight observed state values, then replay the trajectory. Use the native 2D renderer or orbit the same terrain and lander in Three.js.
- **Train and inspect a policy.** Start or stop a CPU training job, follow episode returns and their rolling mean, and run a simulation with a validated intermediate or final checkpoint.
- **Test whether it learned.** Compare saved policies against the random baseline on matched evaluation seeds. Inspect per-seed returns, reward distributions, training time and checkpoint size. Export the records as JSON or CSV.

## Planar benchmark results

Three PPO policies initialized with training seed **11** were trained from scratch at different budgets. Each was evaluated on the same 12 environment seeds, **1000–1011**. Higher mean episode return is better.

| Policy | Training interactions | Mean return (points) |
| --- | ---: | ---: |
| Random actions | 0 | −237.89 |
| PPO | 8,192 | −922.12 |
| PPO | 131,072 | −124.73 |
| PPO | 524,288 | 70.34 |

The shortest run scored below random. The longest run finished a landing in 311 steps on seed 1000, earning 205.94 points. Its held-out performance varied across episodes, with a sample standard deviation of 144.25 points. The two longer budgets were tested with one training seed. A follow-up study would repeat them across several independent training seeds. [Protocol and results](EXPERIMENTS.md) · [Short-run and baseline scores](examples/experiment-records.json) · [131,072-step run](examples/budget-study.json) · [524,288-step run](examples/extended-study.json)

## Run locally

Use Git, uv, and Node.js 22.12+ or 24. Start the backend from the project root in one terminal.

```sh
git clone https://github.com/jaitak2121-spec/LunarLanding.git
cd LunarLanding
uv sync --locked --python 3.11
uv run uvicorn lunar.api:app --port 8000
```

Open a second terminal in the same project directory and start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite. To run a complete episode from the terminal, use `uv run python -m lunar.simulation --seed 42` in the project root. [Setup and troubleshooting](SETUP.md)

## Try the demo

For a first look, open **Dashboard → Recorded flights**. All three episodes are available on a fresh checkout. Their labels describe the observed terminal outcome. A positive return can also occur when the lander reaches the time limit.

| Dashboard control | Policy and environment seed | Recorded outcome |
| --- | --- | --- |
| Watch landing | PPO · 1000 | Landed at step 311, +205.94 points |
| Watch failed approach | Random · 42 | Failed at step 123, −351.16 points |
| Watch time limit | PPO · 1025 | Reached step 1,000, +120.16 points |

Both PPO flights used the 524,288-interaction checkpoint from training seed 11. The packaged replays include frames and provenance. Train locally to produce a model for fresh inference. [Recorded flight metadata](lunar/showcase_data/index.json)

The **Simulation laboratory** shows why a new run ended, including hull contact, leaving the test range, resting, and the step limit. Use **Watch successful landing** for a recorded landing. The 3D terrain view adds regolith, rocks, and craters around the recorded Box2D cross-section.

### Run your own experiment

1. In a recorded flight, pause the descent and inspect the observed velocities and leg contacts near touchdown.
2. In **Simulation laboratory**, choose **Random baseline**, enter seed 42 and select **Run simulation**. After termination, open **Saved replay** to inspect the same frames. Drag the 3D viewport to orbit, zoom in, or switch **View mode** to **Native 2D**.
3. In **Training laboratory**, enter seed 11 and a budget of 8,192 interactions. Follow the first completed episodes as they appear. Inspect the saved weights in **Model library**.
4. In **Experiment comparison**, evaluate the final model for 12 episodes starting at seed 1000. Repeat with **Random baseline** and inspect the difference. In **Research center**, export the records to retain individual scores, software versions, seeds and checkpoint IDs.

## Where the data comes from

Gymnasium supplies the LunarLander-v3 benchmark. Box2D advances its two-dimensional physics, and Gymnasium returns an observation and reward after each action. The backend sums the rewards into an episode return. It records native images and geometry every fourth physics step and on termination. The 3D camera, lighting and terrain depth illustrate those recorded positions. The observations describe an educational approximation of landing conditions. [Gymnasium benchmark specification](https://gymnasium.farama.org/environments/box2d/lunar_lander/)

Training uses the Stable-Baselines3 implementation of Proximal Policy Optimization (PPO) with a PyTorch policy network. During evaluation the backend freezes the checkpoint and chooses its most probable action. The random baseline uses a seeded action sampler. Local experiments are saved in SQLite. The three published flights are served separately and excluded from local totals. [Stable-Baselines3 PPO documentation](https://stable-baselines3.readthedocs.io/en/stable/modules/ppo.html) · [Research methodology](RESEARCH.md)

## Project guide

| Area | Implementation |
| --- | --- |
| Simulation and learning | Gymnasium adapter, PPO training worker, checkpoint validation and independent evaluation in [lunar/](lunar/) |
| Application and persistence | FastAPI REST endpoints and WebSockets, Pydantic validation and SQLite experiment tracking in [lunar/api.py](lunar/api.py) and [lunar/store.py](lunar/store.py) |
| User interface | React, TypeScript, Vite, Tailwind, shadcn/ui, Lucide, Recharts and Three.js in [frontend/src/](frontend/src/) |
| Research artifacts | Captured simulation media and measured experiment records in [examples/](examples/), optional pandas and Matplotlib reporting in [lunar/report.py](lunar/report.py) |
| Verification | [GitHub Actions workflow](.github/workflows/verify.yml), Python integration tests in [tests/](tests/), component tests in [frontend/src/](frontend/src/), and Chromium browser tests in [frontend/e2e/](frontend/e2e/) |

The application runs on a developer workstation with one backend process and one active training job. Export a JSON report to share a run, or back up the local data directory to preserve its checkpoints and replays. [Setup and verification](SETUP.md) · [Design](ARCHITECTURE.md) · [Limitations](LIMITATIONS.md) · [Contributing](CONTRIBUTING.md)

## Résumé entry

**LunarLand AI** | Python, PyTorch, FastAPI, React, TypeScript, Three.js

- Built a six-degree-of-freedom MuJoCo landing benchmark and a Three.js workstation with seeded simulation, checkpoints, replay, and evaluation.
- Trained a demonstration-initialized PPO policy that landed on 46 of 50 held-out seeds versus 0 of 50 for random actions.
- Compared three training budgets on 12 matched evaluation seeds. The 524,288-interaction policy averaged 70.34 return points against −237.89 for random actions.
- Built a reproducible South Pole atlas combining NASA LOLA terrain with 7,440 modeled Sun and Earth positions from JPL Horizons to compare five sites across 198 slope-and-weight scenarios.
