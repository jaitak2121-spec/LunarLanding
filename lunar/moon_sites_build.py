"""Extract reproducible native-pixel flight windows from the NASA LOLA GeoTIFF."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from .moon_sites import SITE_FILE
from .polar_build import DEM, PRODUCT, SITES, polar_xy

GRID = 65
TARGET_RADIUS = 3200


def extract(dem):
    spacing = dem.scale
    if spacing != 80:
        raise ValueError("Use the native 80 m LOLA product, not an overview.")
    keys = []
    for identifier, name, lat, lon in SITES:
        x, y = polar_xy(*np.radians([lat, lon]))
        # Pick the closest low-slope approach in the surrounding terrain.
        # An 80 m DEM cannot resolve hazards at the footpad scale.
        offsets = np.arange(-TARGET_RADIUS, TARGET_RADIUS + 1, spacing)
        dx, dy = np.meshgrid(offsets, offsets)
        distance = np.hypot(dx, dy)
        gx = (dem.sample(x+dx+8, y+dy) - dem.sample(x+dx-8, y+dy)) / 16
        gy = (dem.sample(x+dx, y+dy+8) - dem.sample(x+dx, y+dy-8)) / 16
        slopes = np.degrees(np.arctan(np.hypot(gx, gy)))
        eligible = (distance <= TARGET_RADIUS) & (slopes <= 7)
        if not np.any(eligible):
            raise ValueError(f"No low-slope landing target found near {name}.")
        target = np.unravel_index(np.argmin(np.where(eligible, distance, np.inf)), distance.shape)
        x += dx[target]
        y += dy[target]
        col = round((x - dem.left) / spacing - .5)
        row = round((dem.top - y) / spacing - .5)
        half = GRID // 2
        samples = dem.z[row-half:row+half+1, col-half:col+half+1][::-1]
        if samples.shape != (GRID, GRID) or not np.isfinite(samples).all():
            raise ValueError(f"Incomplete elevation window for {name}.")
        elevation = float(dem.sample(x, y))
        keys.append(dict(
            id=identifier, name=name, lat=lat, lon=lon, elevation_m=round(elevation, 2),
            target_offset_m=round(float(distance[target])), slope_deg=round(float(slopes[target]), 2),
            origin=[round(float(dem.left + (col-half+.5)*spacing - x), 6),
                    round(float(dem.top - (row+half+.5)*spacing - y), 6)],
            sample_sha256=hashlib.sha256(samples.astype("<f4").tobytes()).hexdigest(),
            height=np.round(samples.astype(float) - elevation, 4).ravel().tolist(),
        ))
    return dict(product=PRODUCT, spacing_m=spacing, grid=GRID, sites=keys)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dem", type=Path, help="Original LDEM_80S_80MPP_ADJ GeoTIFF")
    args = parser.parse_args()
    data = extract(DEM(args.dem, overview=0))
    SITE_FILE.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
