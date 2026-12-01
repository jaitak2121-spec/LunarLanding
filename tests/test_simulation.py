from lunar.simulation import episode


def test_seeded_random_episode():
    run = episode(42, render=True)
    assert run["frames"][0]["step"] == 0
    assert run["frames"][-1]["step"] == run["steps"]
    assert len(run["frames"][-1]["observation"]) == 8
    assert run["frames"][-1]["image"]
    assert run["reward"] == episode(42)["reward"]


def test_recorded_world_geometry_matches_native_fixtures():
    from contextlib import closing

    import gymnasium as gym
    import numpy as np

    from lunar.simulation import ENV, trajectory

    with closing(gym.make(ENV)) as reference, closing(trajectory(42, render=True)) as stream:
        reference.reset(seed=42)
        reference.action_space.seed(42)
        lander = reference.unwrapped
        initial = next(stream)
        scene = initial["scene"]
        # Terrain fixtures follow the flat boundary fixture. Compare the series of collision edges.
        terrain = scene["terrain"]
        edges = [fixture.shape.vertices for fixture in lander.moon.fixtures]
        for left, right in zip(terrain, terrain[1:]):
            assert any(np.allclose(edge, [left, right]) for edge in edges)
        assert scene["pad"] == [[lander.helipad_x1, lander.helipad_y], [lander.helipad_x2, lander.helipad_y]]
        assert scene["width"] == terrain[-1][0] and scene["height"] > lander.helipad_y
        for _ in range(4):
            reference.step(reference.action_space.sample())
        frame = next(stream)
        assert "scene" not in frame and frame["step"] == 4
        polygons = [frame["geometry"]["hull"], *frame["geometry"]["legs"]]
        for polygon, body in zip(polygons, [lander.lander, *lander.legs], strict=True):
            expected = [list(body.GetWorldPoint(v)) for v in body.fixtures[0].shape.vertices]
            np.testing.assert_allclose(polygon, expected)


def test_planar_failure_reasons_distinguish_range_exit_from_contact():
    left_range = episode(6, render=True)
    crash = episode(42)
    assert left_range["outcome"] == crash["outcome"] == "Failed"
    assert left_range["end_reason"] == "range_exit"
    assert abs(left_range["frames"][-1]["observation"][0]) >= 1
    assert crash["end_reason"] == "terrain_impact"
