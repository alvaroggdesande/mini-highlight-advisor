"""Correct the bundled paint catalogues against an independent reference.

Reference: https://github.com/Arcturus5404/miniature-paints (MIT, (c) 2022 Rick Fleuren).

    python tools/sync_catalogue.py <folder with Vallejo.md, AK.md, Citadel_Colour.md>

Codes are the identity and never change. Names and swatches come from the
reference except where the overrides below say otherwise. Re-running is a no-op.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).parents[1] / "src" / "mini_highlight_advisor" / "data"

# Same paint, different wording: ours is closer to the bottle or older label.
KEEP_NAME = {
    "70.822", "70.825", "70.826", "70.830", "70.833", "70.863", "70.882", "70.906",
    "70.923", "70.924", "70.925", "70.951", "70.969", "72.024", "72.052", "72.053",
    "72.054", *(f"72.0{n}" for n in range(82, 92)),
}
# The reference drops the "Ink" suffix, which would collide with the plain paints.
RENAME = {"72.092": "Brown Ink", "72.093": "Skin Ink", "72.094": "Black Ink"}
# DEFAULT_PALETTE (palette.py) carries these swatches too; keep the two in step.
KEEP_HEX = {"70.950", "70.995", "70.991", "70.990", "70.951"}
# A flat swatch of these says little about the paint, and the reference's are
# unreliable (Gunmetal near-white, Nuln Oil light grey).
KEEP_HEX_FINISH = {"metallic", "wash", "contrast"}


def read_reference(path: Path) -> list[tuple[list[str], str]]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.search(r"`(#[0-9A-Fa-f]{6})`", line)
        if m:
            rows.append(([c.strip() for c in line.strip().strip("|").split("|")], m[1].upper()))
    return rows


def norm(name: str) -> str:
    return re.sub("[^a-z0-9]", "", name.lower().replace("gray", "grey"))


def set_field(entry: str, key: str, value: str) -> str:
    return re.sub(rf'("{key}":\s*)"(?:[^"\\]|\\.)*"',
                  lambda m: m[1] + json.dumps(value, ensure_ascii=False), entry, count=1)


def corrected(p: dict, ref: tuple[str, str, str]) -> dict:
    """The fields of `p` to change, given the reference (name, set, hex)."""
    ref_name, ref_set, ref_hex = ref
    code, out = p["code"], {}
    name = RENAME.get(code, p["name"] if code in KEEP_NAME or norm(p["name"]) == norm(ref_name)
                      else ref_name)
    if p.get("range") == "3Gen Ink" and "ink" not in name.lower().split():
        name += " Ink"
    renamed = name != p["name"]
    if renamed:
        out["name"] = name
    finish = p.get("finish")
    if ref_set.startswith("Metallic") and finish != "metallic":
        out["finish"] = finish = "metallic"
        renamed = True                      # it was filed as a matte paint: ours is no guide
    keep = (code in KEEP_HEX or name.startswith("Fluorescent") or p.get("range") == "Technical"
            or (finish in KEEP_HEX_FINISH and not renamed))
    if not keep and p["hex"].upper() != ref_hex:
        out["hex"] = ref_hex
    return out


def sync(filename: str, lookup) -> None:
    path = DATA / filename
    text = path.read_text(encoding="utf-8")
    n = 0

    def fix(m: re.Match) -> str:
        nonlocal n
        entry = m[0]
        p = json.loads(entry)
        ref = lookup(p)
        changes = corrected(p, ref) if ref else {}
        n += bool(changes)
        for key, value in changes.items():
            if key in p:
                entry = set_field(entry, key, value)
            else:                           # only "finish" can be absent; goes after hex
                entry = re.sub(r'((,\s*)"hex":\s*"[^"]*")',
                               lambda h: f'{h[1]}{h[2]}"{key}": "{value}"', entry, count=1)
        return entry

    new = re.sub(r'\{[^{}]*"code"[^{}]*\}', fix, text)
    json.loads(new)
    path.write_text(new, encoding="utf-8", newline="\n")
    print(f"{filename}: {n} paints corrected")


def main(ref_dir: Path) -> None:
    for ours, theirs in (("vallejo_paints.json", "Vallejo.md"),
                         ("ak_interactive_paints.json", "AK.md")):
        by_code = {c[1]: (c[0], c[2], h) for c, h in read_reference(ref_dir / theirs)}
        sync(ours, lambda p, by_code=by_code: by_code.get(p["code"]))
    # Citadel has no codes: match on name AND range, since Spray/Air reuse names.
    citadel = {(norm(c[0]), c[1]): (c[0], c[1], h)
               for c, h in read_reference(ref_dir / "Citadel_Colour.md")}
    sync("citadel_paints.json", lambda p: citadel.get((norm(p["name"]), p.get("range"))))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
