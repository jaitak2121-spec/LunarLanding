"""Serve the preprocessed, independently reproducible South Pole atlas."""
import csv
from datetime import datetime, timedelta
from functools import lru_cache
import io
import json
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

router = APIRouter(prefix="/api/polar")
ATLAS = Path(__file__).with_name("polar_data") / "atlas.json"


@lru_cache(maxsize=1)
def atlas_data():
    return json.loads(ATLAS.read_text(encoding="utf-8"))


@router.get("/atlas")
def atlas():
    if not ATLAS.is_file():
        raise HTTPException(503, "The polar atlas is unavailable. Rebuild the bundled atlas from the documented sources.")
    return atlas_data()


@router.get("/{identifier}/hours.csv")
def csv_hours(identifier: str):
    data = atlas()
    site = next((candidate for candidate in data["sites"] if candidate["id"] == identifier), None)
    if site is None:
        raise HTTPException(404, "Unknown polar site.")
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["utc", "sun_az_deg", "sun_el_deg", "sun_horizon_deg",
                     "earth_az_deg", "earth_el_deg", "earth_horizon_deg", "both_visible"])
    start = datetime.fromisoformat(data["start"])
    for hour, row in enumerate(site["hours"]):
        writer.writerow([(start + timedelta(hours=hour)).isoformat(), *row,
                         int(row[1] > row[2] and row[4] > row[5])])
    return Response(output.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{identifier}-visibility.csv"'})
