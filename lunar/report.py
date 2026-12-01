"""Plot episode returns from a Research center JSON export or a bundled study."""
import argparse
import json
from pathlib import Path


def plot(records, destination, source_name):
    from matplotlib.figure import Figure
    import pandas as pd

    if isinstance(records, dict) and "evaluation" in records:
        records = [records["evaluation"]]
    if not isinstance(records, list):
        raise ValueError("Expected a Research center JSON export or study record.")

    episodes = []
    for run in records:
        if run["kind"] != "evaluation":
            continue
        for index, score in enumerate(run["scores"]):
            episodes.append({
                "run": f"{run['algorithm']} · {run['id'][:8]}",
                "seed": run["config"]["seed"] + index,
                "return": score,
            })
    if not episodes:
        raise ValueError("The export contains no evaluation episodes.")

    scores = pd.DataFrame(episodes)
    fig = Figure(figsize=(8, 4.5), layout="constrained")
    axis = fig.subplots()
    for label, group in scores.groupby("run", sort=False):
        axis.scatter(group["seed"], group["return"], label=label, alpha=0.8)
    axis.set(xlabel="Evaluation seed", ylabel="Episode return (points)",
             title=f"Independent evaluation episodes\n{source_name}")
    axis.xaxis.get_major_locator().set_params(integer=True)
    axis.legend(fontsize="small")
    fig.savefig(destination, dpi=160)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        if args.output.resolve() == args.export.resolve():
            raise ValueError("Choose an output file separate from the input export.")
        plot(json.loads(args.export.read_text()), args.output, args.export.name)
    except ImportError:
        parser.exit(1, "Install the report dependencies with uv sync --extra reports.\n")
    except (OSError, ValueError, TypeError, KeyError) as exc:
        parser.exit(1, f"Cannot render report: {exc}\n")
