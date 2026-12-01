# Reproducing the example

Train three PPO MLP policies using 8,192 interactions each, with training seeds 11, 22 and 33. Use the default 256-step rollout, one environment and CPU training. For each saved checkpoint, evaluate the deterministic policy for 12 episodes starting at seed 1000. Evaluate the uniformly random baseline on the same seeds. Compare the arithmetic mean of the 12 undiscounted returns and their sample standard deviation.

| Policy | Training seed | Mean return (points) | Episode SD (points) |
| --- | ---: | ---: | ---: |
| Random | — | -237.89 | 86.48 |
| PPO | 11 | -922.12 | 298.97 |
| PPO | 22 | -1410.76 | 1053.95 |
| PPO | 33 | -863.27 | 148.69 |

All three checkpoints scored below the random baseline in this short experiment. Each row summarizes the same 12 evaluation seeds. The raw export includes individual returns, software versions, git revision, hardware, elapsed time, training history and checkpoint digest. Checkpoints are generated locally. [Example records](examples/experiment-records.json)

Reproduce this study in the Training laboratory and Experiment comparison pages. Export a fresh report from the Research center. Match the recorded software and configuration, and keep the new run IDs when comparing repeated experiments.
