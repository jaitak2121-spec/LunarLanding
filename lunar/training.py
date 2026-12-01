import sys
from datetime import datetime, timezone

try:
    import resource
except ImportError:
    resource = None
import threading
import time
from contextlib import closing

import gymnasium as gym
import torch
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.monitor import Monitor

from .simulation import ENV
from . import store
from .models import save_weights


class TrainingJob:
    def __init__(self):
        self.lock = threading.Lock()
        self.thread = None
        self.stop = threading.Event()

    def start(self, config):
        with self.lock:
            if self.thread and self.thread.is_alive():
                raise ValueError("A training job is already running.")
            self.stop.clear()
            run = store.create("training", "PPO", config)
            run.update(steps=0, episodes=[], seconds=0, logs=[], checkpoints=[])
            store.save(run)
            self.thread = threading.Thread(target=self.train, args=(run,), daemon=True)
            self.thread.start()
            return run["id"]

    def train(self, run):
        started = time.monotonic()
        cancel = self.stop
        def log(message):
            run["logs"].append(dict(at=datetime.now(timezone.utc).isoformat(), message=message))

        # Save at most three intermediate policies, after completed PPO updates.
        interval = max(2048, ((run["config"]["steps"] + 1023) // 1024) * 256)

        class Progress(BaseCallback):
            def _on_rollout_start(self):
                if self.num_timesteps and self.num_timesteps % interval == 0:
                    checkpoint = store.create("checkpoint", "PPO", run["config"].copy())
                    checkpoint.update(parent=run["id"], steps=self.num_timesteps,
                                      seconds=time.monotonic() - started, status="completed")
                    save_weights(self.model, checkpoint)
                    store.save(checkpoint)
                    run["checkpoints"].append(checkpoint["id"])
                    log(f"Validated checkpoint at interaction {self.num_timesteps}.")
                    store.save(run)

            def _on_step(self):
                run["steps"] = self.num_timesteps
                run["seconds"] = time.monotonic() - started
                for info in self.locals["infos"]:
                    if "episode" in info:
                        run["episodes"].append(dict(step=self.num_timesteps, reward=info["episode"]["r"]))
                if self.num_timesteps % 128 == 0:
                    if resource is not None:
                        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                        run["process_peak_mib"] = peak / (1024**2 if sys.platform == "darwin" else 1024)
                    store.save(run)
                return not cancel.is_set()

        try:
            log("Started PPO on CPU with one environment and one compute thread.")
            torch.set_num_threads(1)
            with closing(Monitor(gym.make(ENV))) as env:
                model = PPO("MlpPolicy", env, seed=run["config"]["seed"], device="cpu", n_steps=256)
                run["config"].update(
                    policy=type(model.policy).__name__, device=str(model.device), rollout_steps=model.n_steps,
                    batch_size=model.batch_size, epochs=model.n_epochs, learning_rate=model.lr_schedule(1.0),
                    gamma=model.gamma, gae_lambda=model.gae_lambda, clip_range=model.clip_range(1.0),
                    entropy_coefficient=model.ent_coef, value_coefficient=model.vf_coef,
                )
                store.save(run)
                model.learn(run["config"]["steps"], callback=Progress())
                if cancel.is_set():
                    run["status"] = "stopped"
                else:
                    save_weights(model, run)
                    run["status"] = "completed"
                    log("Final checkpoint saved and reloaded.")
        except Exception as exc:
            run.update(status="failed", error=str(exc))
        finally:
            log(run.get("error", run["status"].capitalize()))
            run["seconds"] = time.monotonic() - started
            store.save(run)


job = TrainingJob()
