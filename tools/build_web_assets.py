"""Copia los assets extraidos (extracted/) a web/public/assets y genera manifest.json.

Uso:  python tools/build_web_assets.py
Requiere haber corrido antes:  python tools/gm6_extract.py Uberleben.exe extracted
"""
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "extracted"
DST = ROOT / "web" / "public" / "assets"


def main():
    if DST.exists():
        shutil.rmtree(DST)
    (DST / "sprites").mkdir(parents=True)
    (DST / "sounds").mkdir()
    (DST / "fonts").mkdir()
    (DST / "backgrounds").mkdir()

    manifest = {"sprites": {}, "sounds": {}, "fonts": {}, "backgrounds": {}}

    for sp in json.load(open(SRC / "sprites.json")):
        name = sp["name"]
        src_dir = SRC / "sprites" / name
        frames = sorted(src_dir.glob("*.png"))
        dst_dir = DST / "sprites" / name
        dst_dir.mkdir()
        for f in frames:
            shutil.copy2(f, dst_dir / f.name)
        manifest["sprites"][name] = {
            "n": len(frames),
            "w": sp["width"],
            "h": sp["height"],
            "ox": sp["origin_x"],
            "oy": sp["origin_y"],
            "bbox": [sp["bbox_left"], sp["bbox_top"], sp["bbox_right"], sp["bbox_bottom"]],
            "precise": sp["precise"],
        }

    for s in json.load(open(SRC / "sounds.json")):
        if not s.get("exported"):
            continue
        shutil.copy2(SRC / "sounds" / s["exported"], DST / "sounds" / s["exported"])
        manifest["sounds"][s["name"]] = {
            "file": s["exported"],
            "volume": s["volume"],
            "pan": s["pan"],
        }

    for f in json.load(open(SRC / "fonts.json")):
        name = f["name"]
        shutil.copy2(SRC / "fonts" / f"{name}.png", DST / "fonts" / f"{name}.png")
        manifest["fonts"][name] = {
            "tex_w": f["tex_w"],
            "tex_h": f["tex_h"],
            "glyphs": {
                str(ord(ch)): [g["x"], g["y"], g["w"], g["h"], g["shift"], g["offset"]]
                for ch, g in f["glyphs"].items()
            },
        }

    for b in json.load(open(SRC / "backgrounds.json")):
        name = b["name"]
        p = SRC / "backgrounds" / f"{name}.png"
        if p.exists():
            shutil.copy2(p, DST / "backgrounds" / f"{name}.png")
            manifest["backgrounds"][name] = {"w": b.get("width"), "h": b.get("height")}

    (DST / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))
    n = sum(1 for _ in DST.rglob("*") if _.is_file())
    print(f"OK: {n} archivos en {DST}")


if __name__ == "__main__":
    main()
