from contextlib import closing

import numpy as np
from fastapi.testclient import TestClient

from lunar.api import app
from lunar.moon import GRAVITY, MOON, MoonLander, moon_episode
from lunar.training import job


def test_moon_dynamics_use_three_axes_and_body_rotation():
    with closing(MoonLander()) as env:
        env.reset(seed=15)
        env.data.qpos[:] = [0, 0, 2, 1, 0, 0, 0]
        env.data.qvel[:] = 0
        env.step(np.array([-1., 0, 0, 0]))
        np.testing.assert_allclose(env.data.qvel[:3], [0, 0, -GRAVITY * .05], atol=1e-6)
        for _ in range(8):
            env.step(np.array([.3, .7, -.5, .5]))
        x, y, z = env.data.qpos[:3]
        assert abs(x) > .001 and abs(y) > .001 and z != 2
        assert all(abs(env.data.qpos[i]) > .001 for i in (4, 5, 6))
        np.testing.assert_allclose(np.linalg.norm(env.data.qpos[3:]), 1)


def test_moon_contacts_distinguish_safe_and_hard_touchdown():
    import mujoco

    for speed, expected in [(-.25, "Landed"), (-1.5, "Crash landing")]:
        with closing(MoonLander()) as env:
            env.reset(seed=15)
            env.data.qpos[:] = [0, 0, .405, 1, 0, 0, 0]
            env.data.qvel[:] = [0, 0, speed, 0, 0, 0]
            mujoco.mj_forward(env.model, env.data)
            for _ in range(4):
                _, _, ended, _, info = env.step(np.zeros(4))
                if ended:
                    break
            assert ended and info["outcome"] == expected
            assert info["contact"]["vertical_speed"] < 0
            assert (info["contact"]["reason"] is None) == (expected == "Landed")


def test_moon_api_training_evaluation_and_replay(tmp_path, monkeypatch):
    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        scene = api.get("/api/moon/scene").json()
        assert len(scene["height"]) == scene["grid"]**2
        response = api.post("/api/moon/simulate", json={"seed":42})
        assert response.status_code == 200
        flight = response.json()
        assert flight["environment"] == MOON
        assert flight["outcome"] == "Crash landing" and flight["contact"]["horizontal_speed"] > .55
        assert flight["steps"] == moon_episode(42)["steps"]
        assert api.get("/api/moon/replay/" + flight["id"]).json() == flight["frames"]
        assert len(flight["frames"][0]["rotation"]) == 4
        receipt = api.post("/api/moon/train", json={"seed":8,"steps":256})
        assert receipt.status_code == 202
        identifier = receipt.json()["id"]
        job.thread.join(timeout=30)
        record = next(row for row in api.get("/api/runs").json() if row["id"] == identifier)
        assert record["environment"] == MOON and record["status"] == "completed", record
        assert api.post("/api/simulate", json={"model":identifier}).status_code == 422
        scored = api.post("/api/moon/evaluate", json={"model":identifier,"seed":9000,"count":3}).json()
        assert len(scored["scores"]) == len(scored["outcomes"]) == 3
        assert scored["landings"] == scored["outcomes"].count("Landed")


def test_scenario_presets_and_initial_overrides(tmp_path, monkeypatch):
    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        scene = api.get("/api/moon/scene").json()
        assert {preset["id"] for preset in scene["scenarios"]} == {
            "landing", "crash", "off-pad", "boundary", "attitude", "timeout",
        }
        for preset in scene["scenarios"]:
            flight = api.post("/api/moon/simulate", json=preset["config"]).json()
            assert flight["outcome"] == preset["outcome"], flight
            assert flight["frames"][-1]["step"] == flight["steps"]
            if preset["config"]["initial"] is not None:
                initial = preset["config"]["initial"]
                assert flight["frames"][0]["position"] == [initial[axis] for axis in ("x", "y", "z")]

        custom = {"model": "fixed", "initial": {"z": 1.8}, "controls": {"throttle": 0}}
        assert api.post("/api/moon/simulate", json=custom).json()["outcome"] == "Crash landing"
        custom["initial"]["x"] = custom["initial"]["y"] = 2.8
        assert api.post("/api/moon/simulate", json=custom).status_code == 422
        assert api.post("/api/moon/simulate", json={"controls": {"throttle": 1.1}}).status_code == 422


def test_real_terrain_runs_both_approaches_at_each_site(tmp_path, monkeypatch):
    import mujoco

    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        sites = api.get("/api/moon/scene").json()["sites"]
        assert len(sites) == 5
        assert len({site["sample_sha256"] for site in sites}) == 5
        assert api.get("/api/moon/scene?site=unknown").status_code == 404
        assert api.post("/api/moon/simulate", json={"site": "unknown"}).status_code == 404
        for site in sites:
            scene = api.get("/api/moon/scene", params={"site": site["id"]}).json()
            assert scene["region"]["spacing"] == 80
            assert site["slope_deg"] <= 7
            height = np.array(scene["height"]).reshape(scene["grid"], scene["grid"])
            spacing = 2*scene["size"]/(scene["grid"]-1)
            with closing(MoonLander(height)) as env:
                env.reset(seed=42)
                for row, col in [(25, 39), (40, 26)]:
                    origin = [col*spacing-scene["size"], row*spacing-scene["size"], 10]
                    distance = mujoco.mj_ray(env.model, env.data, origin, [0, 0, -1],
                                             None, True, 1, np.zeros(1, dtype=np.int32))
                    np.testing.assert_allclose(10-distance, height[row, col], atol=1e-6)
            for preset in scene["scenarios"]:
                flight = api.post("/api/moon/simulate", json=preset["config"]).json()
                assert flight["outcome"] == preset["outcome"]
                assert flight["config"]["site"] == site["id"]
                assert api.get("/api/moon/replay/" + flight["id"]).json() == flight["frames"]
        records = api.get("/api/runs").json()
        assert {record["config"]["site"] for record in records} == {site["id"] for site in sites}
