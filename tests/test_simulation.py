from lunar.simulation import episode


def test_seeded_random_episode():
    run = episode(42, render=True)
    assert run["frames"][0]["step"] == 0
    assert run["frames"][-1]["step"] == run["steps"]
    assert len(run["frames"][-1]["observation"]) == 8
    assert run["frames"][-1]["image"]
    assert run["reward"] == episode(42)["reward"]
