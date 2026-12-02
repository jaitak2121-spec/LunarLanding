"""Export the public site data from the same code used by the native lab."""
import json
from pathlib import Path

from .moon import DECIMATION, GRAVITY, STEP_LIMIT, terrain_model
from .moon_api import resolve_site, scene
from .moon_sites import site_catalog


def build():
    output = Path(__file__).resolve().parent.parent / "frontend/public/moon-sites"
    output.mkdir(parents=True, exist_ok=True)
    for site in site_catalog():
        identifier = site["id"]
        terrain = scene(identifier)
        terrain.update(published=None, demo_seed=None)
        xml, base, relief = terrain_model(resolve_site(identifier)[0])
        data = dict(terrain=terrain, xml=xml, base=base, relief=relief,
                    gravity=GRAVITY, decimation=DECIMATION, step_limit=STEP_LIMIT)
        (output / f"{identifier}.json").write_text(json.dumps(data, separators=(",", ":")))


if __name__ == "__main__":
    build()
