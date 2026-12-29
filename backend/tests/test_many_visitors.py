"""The free server has 512 MB and a tenth of a CPU: picture work must queue, not pile up."""
import io
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from backend import main


def _png(seed: int) -> bytes:
    arr = np.random.default_rng(seed).integers(0, 255, (48, 40, 3)).astype("uint8")
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def _upload(client, seed):
    return client.post("/api/photo", files={"file": ("m.png", _png(seed), "image/png")})


def test_picture_jobs_run_one_at_a_time(monkeypatch):
    lock, running, peak = threading.Lock(), 0, 0

    def tracked(real):
        def run(*args, **kwargs):
            nonlocal running, peak
            with lock:
                running += 1
                peak = max(peak, running)
            try:
                time.sleep(0.03)
                return real(*args, **kwargs)
            finally:
                with lock:
                    running -= 1
        return run

    monkeypatch.setattr(main, "prepare_shading", tracked(main.prepare_shading))
    monkeypatch.setattr(main, "analyze_regions", tracked(main.analyze_regions))
    with TestClient(main.app) as client, ThreadPoolExecutor(12) as pool:
        photo = _upload(client, 1000).json()
        body = {"photo_id": photo["photo_id"], "whole": photo["default_whole"]}
        jobs = [pool.submit(_upload, client, 1001 + i) for i in range(6)]
        jobs += [pool.submit(client.post, "/api/analyze", json=body) for _ in range(6)]
        assert [j.result().status_code for j in jobs] == [200] * 12
    assert peak == 1


def test_light_requests_answer_while_a_photo_is_processed(monkeypatch):
    started, release = threading.Event(), threading.Event()
    real = main.prepare_shading

    def slow(*args):
        started.set()
        release.wait(10)
        return real(*args)

    monkeypatch.setattr(main, "prepare_shading", slow)
    with TestClient(main.app) as client, ThreadPoolExecutor(2) as pool:
        upload = pool.submit(_upload, client, 2000)
        try:
            assert started.wait(5)
            assert pool.submit(client.get, "/api/health").result(timeout=5).status_code == 200
            assert not upload.done()
        finally:
            release.set()
        assert upload.result().status_code == 200


def test_a_plan_survives_a_crowd():
    """A painter who pauses must not lose the plan because 100 others changed a colour."""
    client = TestClient(main.app)
    photo = _upload(client, 3000).json()
    body = {"photo_id": photo["photo_id"], "whole": photo["default_whole"]}
    token = client.post("/api/analyze", json=body).json()["result_token"]
    req = main.result_cache.get(token)
    for i in range(100):
        main.result_cache.set(f"other{i}", req)
    assert client.get("/api/plans", params={"token": token}).status_code == 200
