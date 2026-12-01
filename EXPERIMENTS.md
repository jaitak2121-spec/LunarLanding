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

## Training budget and landing outcomes

Two further runs started fresh from training seed 11 with the same PPO rollout size. Each final checkpoint was scored on seeds 1000–1011 exactly as above. The final column gives the terminal outcome recorded by a separate simulation on seed 1000.

| Environment interactions | Mean evaluation return (points) | Episode SD (points) | Seed 1000 outcome |
| ---: | ---: | ---: | --- |
| 131,072 | −124.73 | 62.63 | Failed after 276 steps |
| 524,288 | 70.34 | 144.25 | Landed after 311 steps |

On this seed set, training for 524,288 interactions increased mean return relative to both the 8,192-step policy (−922.12) and the random baseline (−237.89). The larger policy budget still produced individual returns as low as −87.15. Its approximate 95% bootstrap interval for the mean was [−6.69, 144.12] points. Each longer budget has only one training seed. The revisions in the records differ, and the later run includes checkpoint logging. Conclusions about consistency across training seeds require repeating the longer budgets with independent training seeds. [131,072-step study](examples/budget-study.json) · [524,288-step study](examples/extended-study.json)

To repeat either run, enter training seed 11 and the desired interaction budget in the Training laboratory. In Experiment comparison, evaluate the final model on 12 episodes starting at 1000. To inspect the landing, select the same model in the Simulation laboratory, set seed 1000, and run the episode. Replaying a measured trajectory does not add an independent evaluation sample.
