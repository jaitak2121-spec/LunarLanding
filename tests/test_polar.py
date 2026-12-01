import csv
import io

import numpy as np
from fastapi.testclient import TestClient

from lunar.api import app
from lunar.polar_build import OBSERVER_HEIGHT, RADIUS, polar_xy, skyline


def test_polar_axes_and_curvature_against_a_flat_spherical_moon():
    x, y = polar_xy(-np.pi/2, 0.0)
    assert x == 0 and y == 0
    east, north = polar_xy(np.radians(-89), np.pi/2)
    assert 30_000 < east < 31_000 and abs(north) < 1e-9

    class Sphere:
        scale = 320

        def sample(self, x, y):
            return np.zeros_like(x)

    angle = np.arange(320, 150_001, 320) / RADIUS
    eastward = np.sqrt((RADIUS*np.sin(angle))**2)
    downward = OBSERVER_HEIGHT + 2*RADIUS*np.sin(angle/2)**2
    expected = -np.degrees(np.min(np.arctan(downward/eastward)))
    np.testing.assert_allclose(skyline(Sphere(), np.radians(-89), .4, 0), expected, atol=1e-9)


def test_published_ephemerides_match_horizons_and_csv_export():
    with TestClient(app) as api:
        atlas = api.get("/api/polar/atlas").json()
        assert len(atlas["sites"]) == 5 and atlas["count"] == 744
        assert atlas["validation"]["samples"] == 360
        for site in atlas["sites"]:
            data = np.array(site["hours"])
            assert data.shape == (744, 6)
            assert np.isfinite(data).all()
            assert np.all((data[:, [0, 3]] >= 0) & (data[:, [0, 3]] < 360))
            for az, horizon in [(0, 2), (3, 5)]:
                sampled = np.interp(data[:, az], np.arange(360), site["horizon"], period=360)
                np.testing.assert_allclose(data[:, horizon], sampled, atol=0.00006)
            response = api.get(f"/api/polar/{site['id']}/hours.csv")
            rows = list(csv.DictReader(io.StringIO(response.text)))
            assert len(rows) == 744
            assert rows[0]["utc"] == "2026-12-01T00:00:00+00:00"
            assert rows[-1]["utc"] == "2026-12-31T23:00:00+00:00"
            expected = (data[:, 1] > data[:, 2]) & (data[:, 4] > data[:, 5])
            assert [bool(int(row["both_visible"])) for row in rows] == expected.tolist()
        assert api.get("/api/polar/unknown/hours.csv").status_code == 404
