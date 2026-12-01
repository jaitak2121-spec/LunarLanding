# Contributing

Run the Python tests, frontend component test and production build described in [Setup](SETUP.md). For a physics or policy change, run a complete episode and confirm its final step and return match the saved replay. For schema changes, check previously recorded experiments and exports.

Keep environment stepping in the Python adapter. Add new algorithms behind the training and policy-loading boundary. Supply an explicit seed, record the configuration and retain per-episode scores. Use informative empty states when measurements are unavailable.

Commit coherent, independently understandable changes. Keep private credentials, local experiment databases, dependency directories and large checkpoint files out of source control.
