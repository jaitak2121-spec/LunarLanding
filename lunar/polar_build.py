"""Build the offline polar atlas from a NASA LOLA GeoTIFF and JPL Horizons."""
import argparse
import csv
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import subprocess
from urllib.parse import urlencode

import numpy as np
from PIL import Image

PRODUCT = "https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_80S_80MPP_ADJ.TIF"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
DATA_BOOK = "https://ntrs.nasa.gov/citations/20250002845"
RADIUS = 1_737_400.0
HORIZON_RANGE = 150_000
OBSERVER_HEIGHT = 2.0
START = datetime(2026, 12, 1, tzinfo=timezone.utc)
HOURS = 744
# NASA Lunar Surface Data Book, table A2.1-1. Longitudes positive east.
SITES = (
    ("connecting", "Connecting Ridge", -89.4632, -137.49),
    ("shackleton", "Shackleton Rim", -89.7668, -171.87),
    ("de-gerlache", "de Gerlache Rim 1", -88.6834, -67.9321),
    ("haworth", "Haworth", -86.7639, -22.777),
    ("nobile", "Nobile Rim 1", -85.4381, 37.36667),
)

BASE = Path(__file__).resolve().parent.parent


def polar_xy(latitude, longitude):
    radius = 2 * RADIUS * np.tan((np.pi/2 + latitude)/2)
    return radius * np.sin(longitude), radius * np.cos(longitude)


class DEM:
    def __init__(self, path, overview=2):
        with Image.open(path) as image:
            self.left, self.top = image.tag_v2[33922][3:5]
            width = image.width * image.tag_v2[33550][0]
            assert image.tag_v2[34736][0:2] == (-90.0, 0.0)
            assert image.tag_v2[34736][5] == RADIUS
            image.seek(overview)
            self.scale = width / image.width
            self.z = np.asarray(image).copy()
        self.sha256 = hashlib.sha256(self.z.astype("<f4").tobytes()).hexdigest()

    def sample(self, x, y):
        col, row = (x - self.left)/self.scale - .5, (self.top - y)/self.scale - .5
        j, i = np.floor(col).astype(int), np.floor(row).astype(int)
        inside = (i >= 0) & (j >= 0) & (i < self.z.shape[0]-1) & (j < self.z.shape[1]-1)
        i, j = np.clip(i, 0, self.z.shape[0]-2), np.clip(j, 0, self.z.shape[1]-2)
        u, v = col-j, row-i
        value = (1-v)*((1-u)*self.z[i,j] + u*self.z[i,j+1]) + v*((1-u)*self.z[i+1,j] + u*self.z[i+1,j+1])
        return np.where(inside, value, np.nan)


def skyline(dem, latitude, longitude, elevation):
    delta = np.arange(dem.scale, HORIZON_RANGE + 1, dem.scale)[None, :] / RADIUS
    bearing = np.radians(np.arange(360))[:, None]
    lat = np.arcsin(np.sin(latitude)*np.cos(delta) + np.cos(latitude)*np.sin(delta)*np.cos(bearing))
    lon = longitude + np.arctan2(np.sin(bearing)*np.sin(delta)*np.cos(latitude),
                                 np.cos(delta) - np.sin(latitude)*np.sin(lat))
    radius = RADIUS + dem.sample(*polar_xy(lat, lon))
    if not np.isfinite(radius).all():
        raise ValueError("The source DEM does not cover every horizon ray.")
    return np.degrees(np.max(np.arctan2(radius*np.cos(delta) - RADIUS - elevation - OBSERVER_HEIGHT,
                                       radius*np.sin(delta)), axis=1))


def ephemeris(cache, key, target, lat, lon, elevation):
    params = {
        "format": "text", "COMMAND": target, "CENTER": "coord@301", "COORD_TYPE": "GEODETIC",
        "SITE_COORD": f"{lon},{lat},{(elevation + OBSERVER_HEIGHT)/1000:.6f}",
        "START_TIME": START.strftime("%Y-%m-%d %H:%M"),
        "STOP_TIME": (START + timedelta(hours=HOURS-1)).strftime("%Y-%m-%d %H:%M"),
        "STEP_SIZE": "1 h", "QUANTITIES": "4", "CSV_FORMAT": "YES", "OBJ_DATA": "NO",
    }
    url = HORIZONS + "?" + urlencode(params)
    path = cache / f"{key}-{target}-{hashlib.sha256(url.encode()).hexdigest()[:12]}.txt"
    if not path.exists():
        raw = subprocess.check_output(["curl", "-fsSL", "--retry", "1", "--max-time", "30", url])
        path.write_bytes(raw)
    raw = path.read_bytes()
    text = raw.decode()
    if "$$SOE" not in text or "Center pole/equ : MEAN_ME" not in text:
        raise ValueError(text[:1800])
    records = list(csv.reader(text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()))
    timestamps = [datetime.strptime(row[0].strip(), "%Y-%b-%d %H:%M").replace(tzinfo=timezone.utc) for row in records]
    if timestamps != [START + timedelta(hours=i) for i in range(HOURS)]:
        raise ValueError("Horizons returned an unexpected time grid.")
    return np.array([[float(row[3]), float(row[4])] for row in records]), {
        "query": url, "sha256": hashlib.sha256(raw).hexdigest(),
        "ephemeris": next(line.strip() for line in text.splitlines() if line.startswith("Target body name")),
    }


def map_images(dem, directory):
    extent, pixels = 168_000, 600
    axis = (np.arange(pixels) + .5) / pixels * 2 * extent - extent
    x, y = np.meshgrid(axis, axis[::-1])
    terrain = dem.sample(x, y)
    north, east = np.gradient(terrain, 2*extent/pixels)
    slope = np.degrees(np.arctan(np.hypot(east, north)))
    shade = (.69 - .43*east - .61*north) / np.sqrt(1+east**2+north**2)
    relief = np.clip((terrain + 4200)/9000, 0, 1)
    gray = np.uint8(np.clip((shade*.67 + relief*.33)*255, 0, 255))
    hue = np.clip(slope/19, 0, 1)[..., None]
    color = (np.array([53,133,125])*(1-hue) + np.array([230,134,77])*hue)
    scaled = np.uint8(np.clip(color*(.60+.53*shade[...,None]), 0, 255))
    directory.mkdir(parents=True, exist_ok=True)
    Image.fromarray(gray).save(directory/"relief.webp", quality=88)
    Image.fromarray(scaled).save(directory/"slope.webp", quality=88)
    return extent


def compare_surrogates(sites):
    """Leave one bearing in five out of each site's fit, including interpolation."""
    import torch

    torch.manual_seed(726)
    torch.set_num_threads(1)
    bearings = np.arange(360)
    held = bearings % 5 == 2
    angles = np.radians(bearings[:, None] * np.arange(1, 9))
    features = torch.tensor(np.column_stack((np.cos(angles), np.sin(angles))), dtype=torch.float32)
    interpolation_errors, network_errors = [], []
    for site in sites:
        horizon = np.asarray(site["horizon"])
        prediction = np.interp(bearings[held], bearings[~held], horizon[~held], period=360)
        interpolation_errors.extend(abs(prediction - horizon[held]))
        model = torch.nn.Sequential(torch.nn.Linear(16, 24), torch.nn.Tanh(), torch.nn.Linear(24, 1))
        optimizer = torch.optim.Adam(model.parameters(), lr=.015)
        response = torch.tensor(horizon[~held], dtype=torch.float32)
        for _ in range(360):
            loss = torch.nn.functional.mse_loss(model(features[~held]).squeeze(-1), response)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
        with torch.no_grad():
            prediction = model(features[held]).squeeze(-1).numpy()
        network_errors.extend(abs(prediction - horizon[held]))
    return {
        "samples": len(network_errors),
        "interpolation_mae": round(float(np.mean(interpolation_errors)), 6),
        "network_mae": round(float(np.mean(network_errors)), 6),
        "network_parameters_per_site": sum(p.numel() for p in model.parameters()),
    }


def build(dem_path, cache, out, map_dir):
    cache.mkdir(parents=True, exist_ok=True)
    dem = DEM(dem_path)
    extent = map_images(dem, map_dir)
    sites = []
    raw_sources = {}
    for key, title, lat, lon in SITES:
        latitude, longitude = np.radians([lat, lon])
        x, y = polar_xy(latitude, longitude)
        height = float(dem.sample(x, y))
        horizon = skyline(dem, latitude, longitude, height)
        d = np.arange(-1600, 1601, dem.scale)
        dx, dy = np.meshgrid(d, d)
        local = dem.sample(x+dx, y+dy)
        derivative_y, derivative_x = np.gradient(local, dem.scale)
        slopes = np.degrees(np.arctan(np.hypot(derivative_x, derivative_y)))[np.hypot(dx,dy) <= 1600]
        directions = []
        sources = []
        for body in ("10", "399"):
            angles, source = ephemeris(cache, key, body, lat, lon, height)
            correction = np.interp(angles[:,0], np.arange(360), horizon, period=360)
            directions.append(np.column_stack((angles, correction)))
            sources.append(source)
        raw_sources[key] = sources
        sites.append(dict(id=key, name=title, lat=lat, lon=lon,
                          x=round(float((x+extent)/(2*extent)),6), y=round(float((extent-y)/(2*extent)),6),
                          elevation_m=round(height,2), slopes=np.round(slopes,4).tolist(),
                          horizon=np.round(horizon,4).tolist(),
                          hours=np.round(np.column_stack(directions),6).tolist()))
        print(f"{title}: {len(slopes)} terrain samples, {HOURS} ephemeris hours", flush=True)
    result = dict(start=START.isoformat(), count=HOURS, resolution_m=dem.scale, range_km=150,
                  observer_m=OBSERVER_HEIGHT, slope_radius_m=1600, extent_km=extent/1000,
                  sources=dict(terrain=PRODUCT, coordinates=DATA_BOOK, ephemeris=HORIZONS,
                               overview_sha256=dem.sha256, queries=raw_sources),
                  sites=sites, validation=compare_surrogates(sites))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dem", type=Path, help="LOLA LDEM_80S_80MPP_ADJ GeoTIFF")
    parser.add_argument("--cache", type=Path, required=True, help="Directory for raw Horizons responses")
    args = parser.parse_args()
    build(args.dem, args.cache, BASE/"lunar/polar_data/atlas.json", BASE/"frontend/public/polar")
