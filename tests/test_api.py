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
