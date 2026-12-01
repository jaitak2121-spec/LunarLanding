from fastapi.testclient import TestClient

from lunar.api import app
from lunar.training import job


def test_lab_workflow(tmp_path, monkeypatch):
    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        run = api.post("/api/simulate", json={"seed":7}).json()
        assert api.get("/api/replay/"+run["id"]).json() == run["frames"]
        assert api.post("/api/train", json={"steps":3}).status_code == 422
        ident = api.post("/api/train", json={"steps":256}).json()["id"]
        job.thread.join(60)
        model = next(r for r in api.get("/api/runs").json() if r["id"]==ident)
        assert model["status"] == "completed", model
        assert model["versions"] and model["bytes"] > 0
        for agent in [ident, None]:
            result = api.post("/api/evaluate", json={"seed":100,"model":agent,"count":2}).json()
            assert result["mean"] == sum(result["scores"])/2
        assert api.get("/api/export/json").json() == api.get("/api/runs").json()
        assert ident in api.get("/api/export/csv").text
        assert api.delete("/api/models/"+ident).is_success
        assert api.post("/api/simulate", json={"model":ident}).status_code == 404
        second = api.post("/api/train", json={"steps":1048576}).json()["id"]
        assert api.post("/api/train", json={"steps":256}).status_code == 409
        api.post("/api/stop")
        job.thread.join(60)
        assert next(r for r in api.get("/api/runs").json() if r["id"]==second)["status"]=="stopped"


def test_live_stream_matches_saved_replay(tmp_path, monkeypatch):
    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api, api.websocket_connect("/api/live") as ws:
        ws.send_json({"seed": 4})
        frames = []
        while True:
            message = ws.receive_json()
            if "completed" in message:
                break
            frames.append(message["frame"])
            ws.send_text("next")
        run = message["completed"]
        assert frames[-1]["reward"] == run["reward"]
        assert api.get("/api/replay/"+run["id"]).json() == frames


def test_model_integrity_and_corrupt_records(tmp_path, monkeypatch):
    from lunar import store
    from contextlib import closing

    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        identifier = api.post("/api/train", json={"steps":4096}).json()["id"]
        job.thread.join(60)
        run = next(r for r in api.get("/api/runs").json() if r["id"] == identifier)
        assert run["checkpoints"] and run["logs"] and run["status"] == "completed"
        assert api.post("/api/evaluate", json={"model":run["checkpoints"][0],"count":1}).is_success
        path = tmp_path / run["checkpoint"]
        with path.open("r+b") as handle:
            handle.write(b"damaged!")
        assert not next(r for r in api.get("/api/runs").json() if r["id"] == identifier).get("checkpoint")
        assert api.post("/api/simulate", json={"model":identifier}).status_code == 404
        with closing(store.connection()) as db, db:
            db.execute("INSERT INTO records VALUES ('damaged', '{')")
        assert any(r["status"]=="unreadable" for r in api.get("/api/runs").json())


def test_invalid_saved_scores_and_observations_report_recovery(tmp_path, monkeypatch):
    import json
    from contextlib import closing
    from lunar import store

    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        result = api.post("/api/evaluate", json={"seed":7, "count":1}).json()
        assert result["seconds"] >= 0 and result["sd"] is None
        result["scores"] = ["corrupt"]
        with closing(store.connection()) as db, db:
            db.execute("UPDATE records SET body = ? WHERE id = ?", (json.dumps(result), result["id"]))
        assert api.get("/api/export/json").json()[0]["status"] == "unreadable"
        replay = api.post("/api/simulate", json={"seed":7}).json()
        frames = replay["frames"]
        frames[1]["observation"] = [1.0]
        (tmp_path / (replay["id"] + ".json")).write_text(json.dumps(frames))
        response = api.get("/api/replay/" + replay["id"])
        assert response.status_code == 422 and "Restore" in response.json()["detail"]


def test_legacy_native_only_replays(tmp_path, monkeypatch):
    import json

    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        simulation = api.post("/api/simulate", json={"seed": 9}).json()
        old_frames = [{key: value for key, value in frame.items() if key not in {"scene", "geometry"}}
                      for frame in simulation["frames"]]
        (tmp_path / (simulation["id"] + ".json")).write_text(json.dumps(old_frames))
        assert api.get("/api/replay/" + simulation["id"]).json() == simulation["frames"]
        old_frames[1]["reward"] += 1
        (tmp_path / (simulation["id"] + ".json")).write_text(json.dumps(old_frames))
        assert api.get("/api/replay/" + simulation["id"]).json() == old_frames


def test_bundled_showcase_is_independent_of_workspace_records(tmp_path, monkeypatch):
    from lunar.records import replay_frames

    monkeypatch.setenv("LUNAR_DATA", str(tmp_path))
    with TestClient(app) as api:
        rows = api.get("/api/showcase").json()
        assert {r["outcome"] for r in rows} == {"Landed", "Failed", "Time limit"}
        assert api.get("/api/showcase/missing").status_code == 404
        for r in rows:
            frames = replay_frames.validate_python(api.get("/api/showcase/" + r["id"]).json())
            assert frames[0].scene and all(frame.geometry for frame in frames)
            assert frames[-1].step == r["steps"] and frames[-1].reward == r["reward"]
            if r["outcome"] == "Time limit":
                assert r["steps"] == 1000
        assert api.get("/api/runs").json() == []
