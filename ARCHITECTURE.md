# Architecture

The Python backend owns simulation state. A generator yields native frames from Gymnasium, followed by a terminal summary. The live WebSocket waits for a client acknowledgement before advancing the next group of steps. This lets pause and playback speed control the simulation. When the episode completes, the server saves the frames and run metadata. Replays read the saved observations and images.

Training uses a worker thread, one CPU compute thread and a 256-step PPO rollout. A lock admits one training job at a time. The SB3 callback collects episode returns, periodically writes progress to SQLite and checks for cancellation. A completed job saves a ZIP checkpoint and reloads it through PPO before publishing its metadata. On startup, the backend marks unfinished records as interrupted.

Evaluation runs a fresh environment per seed. The export contains configuration, scores and model identity so that an evaluation can be joined to its training record. UUIDs distinguish repeated runs with identical inputs. SQLite stores metadata separately from larger replay and checkpoint files. The React client subscribes to experiment updates and calls explicit endpoints to start jobs, evaluate policies and retrieve replays.
