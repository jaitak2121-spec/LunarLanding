# Limitations

LunarLander is an educational two-dimensional benchmark with simplified contact dynamics, discrete engines and unlimited fuel. All state variables and images are simulated. Its returns measure performance under the benchmark reward function. Physical spacecraft design and flight control are outside its scope.

The 3D view draws the benchmark cross-section with illustrative terrain depth and materials. Gymnasium computes motion and collisions in two dimensions.

The live viewport samples every fourth physics step and the terminal step. Failed landings and leaving the viewport share a failure label. A cancelled live episode has no completed replay. Completed training jobs save their final checkpoint. Stopping a job retains its recorded progress and any intermediate checkpoints already validated. Peak memory, when available, describes the entire backend process over its lifetime.

The service is intended for a trusted local user with one server process. Resource limits cover training interactions, simultaneous training jobs and evaluation size. Replay files accumulate on disk. Keep the service bound to loopback. Training performance and bitwise reproducibility can vary with the software and hardware platform.

A confidence interval over episodes from a single checkpoint conditions on that checkpoint. The published budget comparison covers 12 evaluation seeds and a single training seed at the two larger budgets. One successful landing demonstrates a trajectory. Estimating a success rate would require a separate outcome analysis over multiple episodes.

## 3D benchmark

MoonLander3D uses a scaled rigid body, synthetic crater terrain, constant lunar gravity and simplified thrust and attitude actuators. It represents a short terminal approach above a prepared landing circle. It omits fuel mass changes, terrain uncertainty, sensor noise, plume interaction and orbital descent. A landing is classified at first safe contact. The metric measures approach quality in this test range and does not measure post-touchdown settling. Returns from this benchmark use a different reward scale from LunarLander-v3.
