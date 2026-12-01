"""Print the atlas study's full-window comparison as a Markdown table."""
from itertools import groupby

import numpy as np

from .polar_api import atlas_data


def compare(atlas):
    sites = atlas["sites"]
    counts = np.zeros(len(sites))
    slopes = [site["slopes"] for site in sites]
    hours = np.array([site["hours"] for site in sites])
    sun = hours[:, :, 1] > hours[:, :, 2]
    earth = hours[:, :, 4] > hours[:, :, 5]
    both = sun & earth
    geometric = (hours[:, :, 1] > 0) & (hours[:, :, 4] > 0)
    visible = np.stack([sun.mean(axis=1), earth.mean(axis=1)], axis=1)
    flat = np.stack([(np.asarray(slopes) <= threshold).mean(axis=1) for threshold in (5, 8, 12)])
    weights = np.array([(terrain, solar, 10-terrain-solar)
                        for terrain in range(11) for solar in range(11-terrain)]) / 10
    for area in flat:
        values = np.column_stack((area, visible)) @ weights.T
        leaders = np.isclose(values, values.max(axis=0), rtol=0, atol=1e-11)
        counts += (leaders / leaders.sum(axis=0)).sum(axis=1)
    scores = np.column_stack((flat[1], visible)) @ [40, 35, 25]
    return [
        (site["name"], flat[1][i]*100, int(sun[i].sum()), int(earth[i].sum()),
         int(both[i].sum()), max((sum(1 for _ in run) for joint, run in groupby(both[i]) if joint), default=0),
         int(geometric[i].sum()), scores[i], 100*counts[i]/(len(weights)*len(flat)))
        for i, site in enumerate(sites)
    ]


if __name__ == "__main__":
    print("| Site | ≤8° (%) | Sun (h) | Earth (h) | Both (h) | Longest (h) | Flat horizon both (h) | Score | First place (%) |")
    print("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
    atlas = atlas_data()
    for name, flat, sun, earth, both, longest, smooth, score, first in sorted(compare(atlas), key=lambda row: -row[7]):
        print(f"| {name} | {flat:.1f} | {sun} | {earth} | {both} | {longest} | {smooth} | {score:.2f} | {first:.1f} |")
    print("\nHeld-out bearing check:", atlas["validation"])
