import hashlib
import json
import math
import os
import re
from collections import Counter
from pathlib import Path

import numpy as np

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from mini_highlight_advisor.pipeline import (
    analyze_regions, iter_region_plans, region_plan_names, prepare_shading,
)
from mini_highlight_advisor.regions import Region, polygons_to_mask
from mini_highlight_advisor.masking import crop_box
from mini_highlight_advisor.color import delta_e00, hex_to_rgb, lab_of_hex, rgb_to_lab
from mini_highlight_advisor.glow import Glow, apply_glow, glow_steps
from mini_highlight_advisor.overlay import _zone_render
from mini_highlight_advisor.input_check import check_input
from mini_highlight_advisor import samples
from backend.cache import LRU
from backend.core_adapters import decode_image, default_whole, paint_from_model, paint_to_dict
from backend.schemas import (
    AnalyzeRequest, RegionColorSpec as RegionColorSpecModel,
    SchemeGenerateRequest, RampGenerateRequest, MatchRequest, RecipeModel,
    StepsResponse, RegionPlanDto, StepImageDto, SaveProjectRequest,
    PlansManifestResponse, PlanNameDto,
)
from backend.serialize import png_data_uri, to_png_bytes
from backend import project_store

from mini_highlight_advisor.catalog import load_catalog as _load_catalog_raw

_catalog_cache: list | None = None


def _catalog():
    global _catalog_cache
    if _catalog_cache is None:
        _catalog_cache = _load_catalog_raw()
    return _catalog_cache

app = FastAPI(title="Mini Highlight Advisor API")

# Memory budget (512 MB free tier): the heavy objects are the decoded photos in
# shading_cache (~4 MB each). result_cache holds only the small AnalyzeRequest
# per token — step images are rendered on demand in /api/steps and freed after
# the response, never cached — so it can be large and cheap.
shading_cache = LRU(maxsize=8)
result_cache = LRU(maxsize=32)
mask_cache = LRU(maxsize=32)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/photo")
async def upload_photo(file: UploadFile = File(...)):
    data = await file.read()
    photo_id = hashlib.sha256(data).hexdigest()[:16]
    cached = shading_cache.get(photo_id)
    if cached is None:
        rgb, alpha = decode_image(data, file.filename or "upload.png")
        shading = prepare_shading(rgb, alpha)
        shading_cache.set(photo_id, (rgb, alpha, shading))
    else:
        rgb, alpha, shading = cached
    suffix = Path(file.filename or "upload.png").suffix or ".png"
    project_store.save_photo(photo_id, suffix, data)
    checks = [{"id": c.id, "label": c.label, "ok": c.ok, "detail": c.detail}
              for c in check_input(rgb, shading.mask)]
    h, w = rgb.shape[:2]
    return {"photo_id": photo_id, "width": w, "height": h,
            "quality_checks": checks, "default_whole": default_whole()}


def _get_shading(photo_id: str):
    """Return (rgb, alpha, shading) for a photo, rebuilding it from the persisted
    bytes on a cache miss. The in-memory cache is volatile — it is lost whenever
    the worker restarts (free-tier OOM auto-restart, idle spin-down, redeploy) —
    so falling back to disk keeps analysis working instead of 404-ing on an old
    photo_id the client still holds. Returns None only if the photo is truly gone."""
    cached = shading_cache.get(photo_id)
    if cached is not None:
        return cached
    loaded = project_store.load_photo_bytes(photo_id)
    if loaded is None:
        return None
    data, suffix = loaded
    rgb, alpha = decode_image(data, f"{photo_id}{suffix}")
    shading = prepare_shading(rgb, alpha)
    entry = (rgb, alpha, shading)
    shading_cache.set(photo_id, entry)
    return entry


def _analyze_kwargs(req: AnalyzeRequest) -> dict:
    """Resolve a request into the kwargs shared by the eager (analyze_regions)
    and streaming (iter_region_plans) paths, so the two can never drift. Rebuilds
    shading from disk on a cache miss (worker restart) via _get_shading; raises
    404 only if the photo is truly gone."""
    cached = _get_shading(req.photo_id)
    if cached is None:
        raise HTTPException(status_code=404, detail="unknown photo_id; re-upload the photo")
    rgb, alpha, shading = cached
    h, w = rgb.shape[:2]
    palette = [paint_from_model(p) for p in req.whole.palette]

    regions = []
    for rm in req.regions:
        rings = [[(float(x), float(y)) for x, y in ring] for ring in rm.rings]
        key = (req.photo_id, hashlib.sha256(json.dumps(rings).encode()).hexdigest())
        mask = mask_cache.get(key)
        if mask is None:
            mask = polygons_to_mask(rings, (h, w)) & shading.mask
            mask_cache.set(key, mask)
        regions.append(Region(
            name=rm.name, mask=mask,
            palette=[paint_from_model(p) for p in rm.palette],
            coverage=list(rm.coverage), material=rm.material,
        ))

    return dict(
        rgb=rgb, alpha=alpha, default_palette=palette,
        coverage=list(req.whole.coverage), regions=regions,
        edges=req.settings.edge_hl,
        extreme_edge=req.settings.edge_extreme,
        edge_sensitivity=req.settings.edge_sens,
        relief_cap=req.settings.relief_cap,
        per_region_norm=req.settings.per_region_norm,
        whole_material=req.whole.material,
        shading=shading,
    )


def _build_result(req: AnalyzeRequest, *, with_steps: bool):
    """Rebuild the analysis for a request. with_steps=False skips the heavy
    per-band step images (used for the live preview); True renders them (used
    only when the Paint tab requests the paint-along guide)."""
    return analyze_regions(with_steps=with_steps, smooth_preview=req.settings.smooth_preview,
                           **_analyze_kwargs(req))


_STEP_MIN_SIDE = 96   # px of context kept around a tiny region


def _crop(img, box):
    y0, y1, x0, x1 = box
    return img[y0:y1, x0:x1]


def _step_paint(plan, step, edge_pos: int | None, n_edges: int):
    """The PaintColor a step is painted with, from the plan's FINAL palette
    (after relief capping), or None. Mirrors plan_region/edge_steps: bands use
    palette[k]; a two-tier edge pair uses palette[-2] then palette[-1]; a single
    edge step uses palette[-1]. Shade/other kinds have no catalogue paint."""
    pal = getattr(plan, "palette", None) or []
    if not pal:
        return None
    if step.kind == "band":
        return pal[step.index] if 0 <= step.index < len(pal) else None
    if step.kind == "edge" and edge_pos is not None:
        if n_edges == 2 and len(pal) >= 2:
            return pal[-2] if edge_pos == 0 else pal[-1]
        return pal[-1]
    return None


def _plan_to_dto(plan) -> RegionPlanDto:
    """Encode one RegionPlan's step images to base64. Called per plan so the
    plan's heavy full-frame arrays are freed before the next plan is built."""
    steps_out: list[StepImageDto] = []
    edge_steps = [s for s in plan.steps if s.kind == "edge"]
    n_edges = len(edge_steps)
    # Zoom each step to its own part, so a small region is readable at the desk.
    box = crop_box(plan.sub_mask, pad=0.15, min_side=_STEP_MIN_SIDE)
    for step in plan.steps:
        if step.kind == "osl":
            continue  # OSL excluded from the web app
        label = step.label
        if label is None:
            # Band steps don't set label; derive from the plan's role names
            label = (plan.roles[step.index]
                     if step.index < len(plan.roles)
                     else f"Band {step.index + 1}")
        edge_pos = next((i for i, s in enumerate(edge_steps) if s is step), None)
        paint = _step_paint(plan, step, edge_pos, n_edges)
        steps_out.append(StepImageDto(
            index=step.index,
            label=label,
            kind=step.kind,
            zone_png=png_data_uri(_crop(step.zone_rgb, box)),
            cumulative_png=png_data_uri(_crop(step.cumulative_rgb, box)),
            exact_png=png_data_uri(_crop(step.exact_rgb, box)) if step.exact_rgb is not None else None,
            is_last=step.is_last,
            paint_name=paint.name if paint else None,
            paint_hex=paint.hex if paint else None,
            paint_code=(paint.code or None) if paint else None,
            paint_finish=getattr(paint, "finish", None) if paint else None,
        ))
    return RegionPlanDto(
        name=plan.name,
        roles=plan.roles,
        coverage=plan.coverage,
        steps=steps_out,
    )


def _glow_inputs(req: AnalyzeRequest, result, box):
    """(preview, photo, mask, glow) cut to the mini, as glow.py wants them."""
    g = req.settings.glow
    rgb = _get_shading(req.photo_id)[0]
    return (_crop(result.combined_rgb, box), _crop(rgb, box), _crop(result.mask, box),
            Glow(x=g.x - box[2], y=g.y - box[0], rgb=np.array(hex_to_rgb(g.colour), np.float32),
                 strength=g.strength, reach=g.reach, dark=g.dark))


OSL_PLAN = "__osl__"   # not a name: a drawn region may well be called "OSL"
_NOT_FOR_GLAZES = {"Technical", "Dry", "3Gen Ink", "3Gen Transparent"}


def _osl_paints(req: AnalyzeRequest, steps) -> list:
    """The nearest matte paint for each step, from the brand the plan mostly uses. Each
    glaze is lighter than the one before, or painting it would show nothing new."""
    brands = Counter(p.brand for part in [req.whole, *req.regions] for p in part.palette if p.brand)
    brand = brands.most_common(1)[0][0] if brands else None
    matte = [p for p in _catalog() if p.finish == "matte" and p.paint_range not in _NOT_FOR_GLAZES
             and not re.search(r"\bfluo|\bink\b", p.name, re.I)]   # screen colours mislead for these
    pool = [p for p in matte if p.brand == brand] or matte
    picked: list = []
    floor = 0.0   # lightness the next glaze has to beat
    for step in steps:
        lab = rgb_to_lab(tuple(float(v) for v in step.rgb))
        free = [p for p in pool if p not in picked]
        lighter = [p for p in free if lab_of_hex(p.hex)[0] >= floor]
        best = min(lighter or free, key=lambda p: delta_e00(lab, lab_of_hex(p.hex)))
        picked.append(best)
        if step.label != "OSL Light":
            floor = lab_of_hex(best.hex)[0] + 4
    return picked


def _osl_plan(req: AnalyzeRequest) -> RegionPlanDto:
    result = _build_result(req, with_steps=False)
    preview, rgb, mask, glow = _glow_inputs(req, result, crop_box(result.mask))
    steps = glow_steps(preview, rgb, mask, glow)
    paints = _osl_paints(req, steps)
    painted = np.logical_or.reduce([s.zone for s in steps]) if steps else mask
    box = crop_box(painted, pad=0.25, min_side=2 * _STEP_MIN_SIDE)   # zoom in on a small light
    return RegionPlanDto(name=OSL_PLAN, roles=[], coverage=[], steps=[
        StepImageDto(
            index=i, label=s.label, kind="osl",
            zone_png=png_data_uri(_crop(_zone_render(rgb, s.zone), box)),
            cumulative_png=png_data_uri(_crop(s.after, box)), exact_png=None,
            is_last=i == len(steps) - 1, dark_beneath=s.dark_beneath,
            paint_name=p.name, paint_hex=p.hex, paint_code=p.code or None, paint_finish=p.finish,
        ) for i, (s, p) in enumerate(zip(steps, paints))])


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    # Preview only — no step images built or cached (keeps peak memory low).
    result = _build_result(req, with_steps=False)
    # Glow only changes the preview: leaving it out keeps the painting steps already loaded.
    plan_json = req.model_dump_json(exclude={"settings": {"glow"}})
    token = hashlib.sha256((req.photo_id + plan_json).encode("utf-8")).hexdigest()[:16]
    result_cache.set(token, req)  # cache the small request; steps rebuilt on demand
    box = crop_box(result.mask)
    preview = _crop(result.combined_rgb, box)
    osl_token = None
    if req.settings.glow:
        preview = apply_glow(*_glow_inputs(req, result, box))
        osl_token = hashlib.sha256((req.photo_id + req.model_dump_json()).encode("utf-8")).hexdigest()[:16]
        result_cache.set(osl_token, req)
    # The share card cuts the bare photo with the same box, so both pictures line up.
    return {"preview_png": png_data_uri(preview), "result_token": token,
            "crop": [int(v) for v in box], "osl_token": osl_token}


@app.get("/api/plans")
def get_plans(token: str) -> PlansManifestResponse:
    """The region names + order for a result, without rendering any step images.
    Backs the Paint-tab region selector so it can show tabs immediately and fetch
    each region's steps on demand."""
    req = result_cache.get(token)
    if req is None:
        raise HTTPException(status_code=409, detail="token expired; re-analyze to refresh")
    names = region_plan_names(**_analyze_kwargs(req))
    return PlansManifestResponse(plans=[PlanNameDto(name=n) for n in names])


@app.get("/api/steps")
def get_steps(token: str, plan: str | None = None) -> StepsResponse:
    req = result_cache.get(token)
    if req is None:
        raise HTTPException(status_code=409, detail="token expired; re-analyze to refresh")
    if plan == OSL_PLAN:
        if not req.settings.glow:
            raise HTTPException(status_code=404, detail="this plan has no light")
        return StepsResponse(plans=[_osl_plan(req)])
    # Stream plans one at a time: each plan's heavy full-frame step arrays are
    # encoded to base64 (a RegionPlanDto) and then freed before the next plan is
    # built, so peak memory is ONE region's steps, not every region's at once.
    # This is the free-tier (512 MB) OOM fix — peak no longer scales with the
    # number of regions. _analyze_kwargs rebuilds shading from disk on a cache
    # miss (worker restart), so no separate eviction check is needed.
    #
    # `plan` narrows to a single region (the Paint-tab selector's on-demand fetch),
    # so the browser holds one region's step images at a time — the same peak-memory
    # win, now on the client side too.
    plans_out = [_plan_to_dto(p) for p in iter_region_plans(only=plan, **_analyze_kwargs(req))]
    if plan is not None and not plans_out:
        raise HTTPException(status_code=404, detail=f"unknown region plan: {plan}")
    return StepsResponse(plans=plans_out)


@app.get("/api/samples/photos")
def sample_photos():
    """Samples that come with a colour plan first: they make the best first click."""
    out = [{"id": p.path.stem, "name": p.name,
            "has_book": samples.book_path(p.path.stem) is not None}
           for p in samples.list_photos()]
    return sorted(out, key=lambda s: not s["has_book"])


def _sample_or_404(sid: str):
    for p in samples.list_photos():
        if p.path.stem == sid:
            return p
    raise HTTPException(status_code=404, detail="unknown sample id")


@app.get("/api/samples/photos/{sid}/thumb")
def sample_thumb(sid: str):
    from PIL import Image
    sample = _sample_or_404(sid)
    painted = samples.painted_thumb_path(sample.path.stem)
    if painted is not None:
        return FileResponse(painted, headers={"Cache-Control": "public, max-age=86400"})
    with Image.open(sample.path) as im:
        im = im.convert("RGBA")
        # Solid pixels only: background removal leaves a faint haze over the frame.
        im = im.crop(im.getchannel("A").point(lambda a: 255 * (a > 128)).getbbox())
        im.thumbnail((320, 320))
        return Response(content=to_png_bytes(im), media_type="image/png",
                        headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/samples/photos/{sid}/book")
def sample_book(sid: str):
    path = samples.book_path(_sample_or_404(sid).path.stem)
    if path is None:
        raise HTTPException(status_code=404, detail="this sample has no colour plan")
    return json.loads(path.read_text(encoding="utf-8"))


@app.get("/api/samples/photos/{sid}")
def sample_photo(sid: str):
    return FileResponse(_sample_or_404(sid).path)


@app.get("/api/photo/{photo_id}/image")
def photo_image(photo_id: str):
    cached = _get_shading(photo_id)
    if cached is None:
        raise HTTPException(status_code=404, detail="unknown photo_id; re-upload the photo")
    rgb, _alpha, _shading = cached
    return Response(content=to_png_bytes(rgb), media_type="image/png")


@app.get("/api/catalog")
def get_catalog():
    return {"paints": [paint_to_dict(p) for p in _catalog()]}


_NEAREST_K = 3


def _nearest_catalogue(hexv: str, finish: str, owned_codes: set[str]) -> list[dict]:
    """Top-k same-finish catalogue paints by ΔE00, owned or not — "which paint is this colour?"."""
    from mini_highlight_advisor.color import delta_e00, lab_of_hex
    t_lab = lab_of_hex(hexv)
    scored = sorted(
        ((delta_e00(t_lab, lab_of_hex(p.hex)), p) for p in _catalog() if p.finish == finish),
        key=lambda dp: dp[0],
    )[:_NEAREST_K]
    return [{**paint_to_dict(p), "delta_e": round(d, 1), "owned": bool(p.code) and p.code in owned_codes}
            for d, p in scored]


@app.post("/api/match")
def match_paint(req: MatchRequest):
    from mini_highlight_advisor.matching import Target, match
    catalog = _catalog()
    owned = [p for p in catalog if p.code in set(req.owned_codes)]
    target = Target(hex=req.hex, finish=req.finish)
    result = match(target, owned, catalog)
    mix = None
    if result.tier == "mix":
        # Structured recipe so the client can phrase it in the user's language.
        tint = (req.finish == "metallic" and len(result.paints) == 2
                and result.paints[1].finish != "metallic")
        mix = {"parts": list(result.parts), "names": [p.name for p in result.paints], "tint": tint}
    return {
        "nearest": _nearest_catalogue(req.hex, req.finish, set(req.owned_codes)),
        "mix": mix,
        "tier": result.tier,
        "phrase": result.phrase,
        "name": result.paints[0].name if result.paints else None,
        "hex": result.paints[0].hex if result.paints else None,
        "delta_e": result.delta_e if math.isfinite(result.delta_e) else 999.0,
    }


@app.post("/api/scheme/generate")
def scheme_generate(req: SchemeGenerateRequest):
    from mini_highlight_advisor.scheme_gen import RegionColorSpec as PySpec
    from mini_highlight_advisor.scheme_build import build_scheme
    catalog = _catalog()
    owned_set = set(req.owned_codes)
    owned = [p for p in catalog if p.code in owned_set]
    owned_only = len(req.owned_codes) > 0
    py_specs = [
        PySpec(name=s.region_name, surface=s.surface, tone=s.tone, n_bands=s.n_bands)
        for s in req.specs
    ]
    scheme = build_scheme(
        name="generated",
        specs=py_specs,
        anchor_name=req.anchor_name,
        anchor_hex=req.anchor_hex,
        mood=req.mood,
        variant=req.variant,
        owned=owned,
        catalog=catalog,
        owned_only=owned_only,
    )
    return {"palettes": {name: [paint_to_dict(p) for p in pal]
                         for name, pal in scheme.palettes.items()}}


@app.get("/api/recipes")
def list_recipes():
    from mini_highlight_advisor.recipes import load_all
    recipes = load_all()
    return {"recipes": [{"name": r.name,
                         "steps": [{"label": s.label, "hex": s.hex, "paint_ref": s.paint_ref}
                                   for s in r.steps]}
                        for r in recipes]}


@app.post("/api/recipes")
def save_recipe(req: RecipeModel):
    from mini_highlight_advisor.recipes import Recipe, RecipeStep, save_user
    recipe = Recipe(
        name=req.name,
        steps=[RecipeStep(label=s.label, hex=s.hex, paint_ref=s.paint_ref) for s in req.steps],
    )
    save_user(recipe)
    return {"ok": True}


@app.get("/api/collection")
def get_collection():
    from mini_highlight_advisor.collection import load
    return {"owned": sorted(load())}


@app.put("/api/collection")
def put_collection(body: dict):
    from mini_highlight_advisor.collection import save
    owned = set(body.get("owned", []))
    save(owned)
    return {"ok": True}


_RAMP_DEGREES: dict[str, float] = {
    "ramp": 0.0, "complementary": 180.0, "warm": 30.0, "cool": -30.0,
}


@app.post("/api/ramp/generate")
def ramp_generate(req: RampGenerateRequest):
    from mini_highlight_advisor.color import blend_hex_lab, hue_rotate, ramp_from_midtone
    midtone = req.midtone_hex
    if req.blend_hexes and len(req.blend_hexes) == 2:
        midtone = blend_hex_lab(req.blend_hexes[0], req.blend_hexes[1])
    degrees = _RAMP_DEGREES.get(req.variant, 0.0)
    rotated = hue_rotate(midtone, degrees)
    hexes = ramp_from_midtone(rotated, req.n)
    return {"hexes": hexes}


@app.get("/api/recipes/export")
def export_recipes():
    from mini_highlight_advisor.recipes import export_to_json_bytes, load_all, load_builtin
    all_recipes = load_all()
    builtin = {r.name for r in load_builtin()}
    user_recipes = [r for r in all_recipes if r.name not in builtin]
    data = export_to_json_bytes(user_recipes)
    return Response(content=data, media_type="application/json",
                    headers={"Content-Disposition": "attachment; filename=recipes.json"})


@app.post("/api/recipes/import")
async def import_recipes(file: UploadFile = File(...)):
    from mini_highlight_advisor.recipes import import_from_json_bytes, load_all, save_user
    data = await file.read()
    new_recipes = import_from_json_bytes(data)
    for recipe in new_recipes:
        save_user(recipe)
    recipes = load_all()
    return {"recipes": [{"name": r.name,
                         "steps": [{"label": s.label, "hex": s.hex, "paint_ref": s.paint_ref}
                                   for s in r.steps]}
                        for r in recipes]}


@app.get("/api/collection/export")
def export_collection():
    from mini_highlight_advisor.collection import export_to_json_bytes, load
    data = export_to_json_bytes(load())
    return Response(content=data, media_type="application/json",
                    headers={"Content-Disposition": "attachment; filename=collection.json"})


@app.post("/api/collection/import")
async def import_collection(file: UploadFile = File(...)):
    from mini_highlight_advisor.collection import import_from_json_bytes, load, save
    data = await file.read()
    new_owned = import_from_json_bytes(data, _catalog())
    existing = load()
    merged = existing | new_owned
    save(merged)
    return {"owned": sorted(merged)}


@app.get("/api/projects")
def list_projects():
    return {"projects": project_store.list_projects()}


@app.put("/api/projects")
def save_project(req: SaveProjectRequest):
    for angle in req.angles:
        photo_id = angle.get("photo_id")
        if photo_id and project_store.load_photo_bytes(photo_id) is None:
            raise HTTPException(
                status_code=409,
                detail=f"photo {photo_id!r} not found on disk; re-upload the photo before saving",
            )
    manifest = {
        "schema_version": 6,
        "name": req.name,
        "active_angle": req.active_angle,
        "angles": req.angles,
    }
    slug = project_store.save_project(req.name, manifest)
    saved = project_store.load_project(slug)
    return {"slug": slug, "name": req.name, "updated_at": saved["updated_at"]}


@app.get("/api/projects/{slug}/download")
def download_project(slug: str):
    try:
        blob = project_store.project_to_blob(slug)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="project not found")
    return Response(
        content=blob,
        media_type="application/json",
        headers={"Content-Disposition": f"attachment; filename={slug}.json"},
    )


@app.post("/api/projects/upload")
async def upload_project_blob(file: UploadFile = File(...)):
    data = await file.read()
    try:
        manifest, photos = project_store.project_from_blob(data)
        for photo_id, (suffix, photo_bytes) in photos.items():
            project_store.save_photo(photo_id, suffix, photo_bytes)
            if shading_cache.get(photo_id) is None:
                try:
                    rgb, alpha = decode_image(photo_bytes, f"photo{suffix}")
                    shading = prepare_shading(rgb, alpha)
                    shading_cache.set(photo_id, (rgb, alpha, shading))
                except Exception:
                    pass
        slug = project_store.save_project(manifest["name"], manifest)
        return project_store.load_project(slug)
    except (json.JSONDecodeError, KeyError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=f"invalid project blob: {exc}")


@app.get("/api/projects/{slug}")
def get_project(slug: str):
    try:
        manifest = project_store.load_project(slug)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="project not found")
    for angle in manifest.get("angles", []):
        photo_id = angle.get("photo_id")
        if photo_id and shading_cache.get(photo_id) is None:
            result = project_store.load_photo_bytes(photo_id)
            if result is None:
                continue
            photo_bytes, suffix = result
            try:
                rgb, alpha = decode_image(photo_bytes, f"photo{suffix}")
                shading = prepare_shading(rgb, alpha)
                shading_cache.set(photo_id, (rgb, alpha, shading))
            except Exception:
                continue
    return manifest


@app.delete("/api/projects/{slug}")
def delete_project(slug: str):
    project_store.delete_project(slug)
    return {"ok": True}


# Serve the built React SPA in production (after `npm run build`).
# In dev, web/dist doesn't exist — Vite dev server handles the frontend instead.
_dist = os.path.join(os.path.dirname(__file__), "..", "web", "dist")
if os.path.isdir(_dist):
    app.mount("/", StaticFiles(directory=_dist, html=True), name="static")
