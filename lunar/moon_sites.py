"""Load native LOLA samples for the MuJoCo South Pole landing sites."""
from functools import lru_cache
import json
from pathlib import Path

import numpy as np

SITE_FILE = Path(__file__).with_name("moon_data") / "sites.json"


@lru_cache(maxsize=1)
def site_data():
    return json.loads(SITE_FILE.read_text())


def site_catalog():
    return [{key: value for key, value in site.items() if key not in ("height", "origin")}
            for site in site_data()["sites"]]


@lru_cache(maxsize=5)
def site_terrain(identifier, size, grid):
    data = site_data()
    site = next((site for site in data["sites"] if site["id"] == identifier), None)
    if site is None:
        raise ValueError("Unknown lunar landing site.")
    regional = np.asarray(site["height"], dtype=float).reshape(data["grid"], data["grid"])
    axis = np.linspace(-size, size, grid)
    x = (axis - site["origin"][0]) / data["spacing_m"]
    y = (axis - site["origin"][1]) / data["spacing_m"]
    col, row = np.meshgrid(x, y)
    i, j = np.floor(row).astype(int), np.floor(col).astype(int)
    u, v = col - j, row - i
    local = (1-v)*((1-u)*regional[i, j] + u*regional[i, j+1]) + v*((1-u)*regional[i+1, j] + u*regional[i+1, j+1])
    local.flags.writeable = False
    return local, {
        "grid": data["grid"], "spacing": data["spacing_m"],
        "origin": site["origin"], "height": site["height"],
    }
