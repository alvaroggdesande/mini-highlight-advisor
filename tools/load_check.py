"""Simulated painters: python tools/load_check.py BASE_URL USERS [ARRIVAL_SECONDS] [EDITS]
Each one opens the app, sends an own photo, edits colours and opens the painting steps.
Start small on the live app: 15 at once used to crash it. Needs photos in fixtures/."""
import asyncio, glob, json, os, random, statistics as st, sys, time, collections
import httpx
BASE, N = sys.argv[1], int(sys.argv[2]); ARR = float(sys.argv[3]) if len(sys.argv) > 3 else 10
EDITS = int(sys.argv[4]) if len(sys.argv) > 4 else 4
ROOT = os.path.join(os.path.dirname(__file__), "..", "fixtures")
PH = sorted(glob.glob(ROOT + "/necron-*/*.png"))
from PIL import Image
import io
def big(f):
    im = Image.open(f).convert("RGBA"); k = 1024/max(im.size); b = io.BytesIO()
    im.resize((round(im.width*k), round(im.height*k))).save(b, "PNG", compress_level=3); return b.getvalue()
PICS = [big(f) for f in PH[:min(N, 10)]]
rec = collections.defaultdict(list); errs = collections.Counter(); notes = []; size = collections.Counter()
T0 = time.perf_counter()
async def call(c, name, method, url, **kw):
    t = time.perf_counter()
    try:
        r = await c.request(method, url, **kw); code = r.status_code
    except Exception as e:
        r, code = None, type(e).__name__
    dt = time.perf_counter() - t; rec[name].append(dt)
    if r is not None: size[name] += len(r.content)
    if code != 200:
        errs[f"{name} {code}"] += 1
        if len(notes) < 6: notes.append((round(time.perf_counter()-T0), name, code, (r.text[:150] if r is not None else "")))
    return r if code == 200 else None
async def visit(i):
    await asyncio.sleep(random.uniform(0, ARR)); rnd = random.Random(i)
    data = PICS[i % len(PICS)] + os.urandom(8)   # trailing bytes: unique photo id, same picture
    async with httpx.AsyncClient(base_url=BASE, timeout=90, limits=httpx.Limits(max_connections=6)) as c:
        t = time.perf_counter()
        await asyncio.gather(call(c, "page", "GET", "/"), call(c, "catalog", "GET", "/api/catalog"),
                             call(c, "samples", "GET", "/api/samples/photos"))
        await asyncio.sleep(rnd.uniform(1, 4))
        t = time.perf_counter()
        r = await call(c, "photo", "POST", "/api/photo", files={"file": ("a.png", data, "image/png")})
        if not r: return False
        p = r.json(); w, h = p["width"], p["height"]
        ring = lambda x, y: [[[w*x, h*y], [w*(x+.25), h*y], [w*(x+.25), h*(y+.25)], [w*x, h*(y+.25)]]]
        body = {"photo_id": p["photo_id"], "whole": p["default_whole"], "settings": {}, "regions": []}
        tok = None
        for k in range(EDITS):
            a = await call(c, "analyze", "POST", "/api/analyze", json=body)
            if a: tok = a.json()["result_token"]
            if k == 0: rec["FIRST RESULT"].append(time.perf_counter() - t)
            if k < 3: body["regions"].append({"name": f"part {k}", "rings": ring(.2+.15*k, .2+.15*k), **p["default_whole"]})
            await asyncio.sleep(rnd.uniform(2, 6))
        if not tok: return False
        m = await call(c, "plans", "GET", "/api/plans", params={"token": tok})
        if not m: return False
        for pl in m.json()["plans"][:2]:
            await call(c, "steps", "GET", "/api/steps", params={"token": tok, "plan": pl["name"]})
            await asyncio.sleep(rnd.uniform(2, 6))
        return True
async def main():
    ts = [asyncio.create_task(visit(i)) for i in range(N)]
    await asyncio.wait(ts, timeout=float(os.environ.get("MAXS", 100)))
    done = [t.done() and not t.exception() and t.result() for t in ts]; late = [t for t in ts if not t.done()]
    for t in late: t.cancel()
    if late: print("  still waiting when stopped:", len(late))
    print(f"\n{N} users over {ARR:g}s: {sum(map(bool, done))} finished, wall {time.perf_counter()-T0:.0f}s")
    for k, v in rec.items():
        v.sort(); print(f"  {k:13} n={len(v):4} median={st.median(v):6.2f}s p95={v[int(.95*(len(v)-1))]:6.2f}s max={v[-1]:6.2f}s")
    print("  errors:", dict(errs) or "none", "| MB per visitor by type:", {k: round(v/N/2**20, 2) for k, v in size.items()}); [print("   ", n) for n in notes]
asyncio.run(main())
