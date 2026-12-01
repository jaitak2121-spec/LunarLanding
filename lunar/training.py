import hashlib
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
            run.update(steps=0, episodes=[], seconds=0)
            store.save(run)
            self.thread = threading.Thread(target=self.train, args=(run,), daemon=True)
            self.thread.start()
            return run["id"]

    def train(self, run):
        started = time.monotonic()
        cancel = self.stop
        class Progress(BaseCallback):
            def _on_step(self):
                run["steps"] = self.num_timesteps
                run["seconds"] = time.monotonic() - started
                for info in self.locals["infos"]:
                    if "episode" in info:
                        run["episodes"].append(dict(step=self.num_timesteps, reward=info["episode"]["r"]))
                if self.num_timesteps % 128 == 0:
                    store.save(run)
                return not cancel.is_set()

        try:
            torch.set_num_threads(1)
            with closing(Monitor(gym.make(ENV))) as env:
                model = PPO("MlpPolicy", env, seed=run["config"]["seed"], device="cpu", n_steps=256)
                model.learn(run["config"]["steps"], callback=Progress())
                if cancel.is_set():
                    run["status"] = "stopped"
                else:
                    path = store.root() / (run["id"] + ".zip")
                    model.save(path)
                    PPO.load(path, device="cpu")
                    run.update(status="completed", checkpoint=path.name, bytes=path.stat().st_size,
                               sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        except Exception as exc:
            run.update(status="failed", error=str(exc))
        finally:
            run["seconds"] = time.monotonic() - started
            store.save(run)


job = TrainingJob()
