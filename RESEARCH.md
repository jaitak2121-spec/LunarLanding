# Research notes

Can a larger interaction budget improve held-out mean return consistently across independent training seeds? Compare fixed budgets, use identical evaluation seeds across policies, and reserve a separate set for final reporting.

PPO collects trajectories and updates a policy using a clipped objective that limits the incentive to change action probabilities too far in a single update. The random-action baseline gives the experiment a reference policy with no fitting step. [Schulman et al., Proximal Policy Optimization Algorithms](https://arxiv.org/abs/1707.06347)

Training curves measure rewards during learning. Held-out evaluation measures a fixed checkpoint. Report evaluation seed ranges, per-seed returns, mean, variability, interaction count and wall-clock training time. For at least ten evaluation episodes the application reports a percentile bootstrap interval from 2,000 resamples. The interval describes seed variability for that fixed policy. Estimating variability across learned policies requires independent training runs. [Henderson et al., Deep Reinforcement Learning that Matters](https://arxiv.org/abs/1709.06560)

The initial experiment used three training seeds at 8,192 interactions. Two larger budgets were evaluated on one training seed, 11. Repeating the larger budgets with additional training seeds would separate the effect of more interactions from variability between learned policies. Reserve new evaluation seeds for the next study because the current results are already visible. Record all attempted runs to avoid selecting only successful outcomes. [Recorded protocol and results](EXPERIMENTS.md)
