"""Isolate test records and remove them when Playwright stops the backend."""
import os
from tempfile import TemporaryDirectory

import uvicorn

with TemporaryDirectory(prefix="lunar-e2e-") as data:
    os.environ["LUNAR_DATA"] = data
    os.environ["SDL_VIDEODRIVER"] = "dummy"
    uvicorn.run("lunar.api:app", host="127.0.0.1", port=18083, log_level="warning")
