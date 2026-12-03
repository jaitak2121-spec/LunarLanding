"""Export the public site data from the same code used by the native lab."""
import gzip
import json
import shutil
from pathlib import Path

from .moon import DECIMATION, GRAVITY, STEP_LIMIT, terrain_model
from .moon_api import Flight, InitialConditions, WEIGHTS, resolve_site, scene
from .moon_sites import site_catalog
from .polar_api import ATLAS, csv_hours
from .replays import BUNDLE, showcase


def build():
    output = Path(__file__).resolve().parent.parent / "frontend/public/moon-sites"
    output.mkdir(parents=True, exist_ok=True)
    assets = output.parent / "workstation"
    assets.mkdir(exist_ok=True)
    shutil.copyfile(ATLAS, assets / "atlas.json")
    for site in site_catalog():
        (assets / f"{site['id']}-hours.csv").write_bytes(csv_hours(site["id"]).body)
    shutil.copyfile(BUNDLE / "index.json", assets / "showcase.json")
    for run in showcase():
        with gzip.open(BUNDLE / f"{run['id']}.json.gz", "rb") as source:
            (assets / f"{run['id']}.json").write_bytes(source.read())
    checkpoint = json.loads(WEIGHTS.read_text())
    (output / "ppo-actor.json").write_text(json.dumps(checkpoint["layers"], separators=(",", ":")))
    for site in site_catalog():
        identifier = site["id"]
        terrain = scene(identifier)
        for key, label, start in (
            ("ppo-standard", "PPO · standard approach", dict(z=1.8, vx=.05, vz=-.15, roll=4)),
            ("ppo-fast", "PPO · fast tilted approach", dict(z=2, vx=.9, vz=-1.5, roll=15)),
        ):
            initial = InitialConditions(x=.35, y=-.25, pitch=-3, **start)
            config = Flight(model="published", site=identifier, initial=initial)
            terrain["scenarios"].append(dict(id=key, outcome=label, config=config.model_dump()))
        xml, base, relief = terrain_model(resolve_site(identifier)[0])
        data = dict(terrain=terrain, xml=xml, base=base, relief=relief,
                    gravity=GRAVITY, decimation=DECIMATION, step_limit=STEP_LIMIT)
        (output / f"{identifier}.json").write_text(json.dumps(data, separators=(",", ":")))


if __name__ == "__main__":
    build()
