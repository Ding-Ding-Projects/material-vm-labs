"""Compare independently captured design and product PNGs without resampling."""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
TUPLE = {"screen", "state", "theme", "width", "height", "scale", "locale", "motionTimeMs"}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_side(filename, kind):
    data = json.loads(filename.read_text(encoding="utf-8-sig"))
    if data.get("kind") != kind or not data.get("route"):
        raise ValueError(f"{kind} receipt needs its kind and actual route")
    config = data["tuple"]
    if set(config) != TUPLE:
        raise ValueError("Incomplete or unexpected tuple fields")
    for field in ("screen", "state", "theme", "locale"):
        if not isinstance(config[field], str) or not config[field].strip():
            raise ValueError(f"Missing {field}")
    for field in ("width", "height", "scale"):
        if type(config[field]) is not int or config[field] <= 0:
            raise ValueError(f"Invalid {field}")
    if type(config["motionTimeMs"]) is not int or config["motionTimeMs"] < 0:
        raise ValueError("Invalid motion time")
    source = (filename.parent / data["source"]).resolve()
    if kind == "reference":
        rel = source.relative_to(ROOT / "design" / "canvases")
        if not rel.name.endswith(".dc.html"):
            raise ValueError("Expected an original canvas board")
        tracked = source.relative_to(ROOT).as_posix()
        recorded = subprocess.check_output(["git", "rev-parse", f"HEAD:{tracked}"], cwd=ROOT)
        actual = subprocess.check_output(["git", "hash-object", f"--path={tracked}", str(source)], cwd=ROOT)
        if actual != recorded:
            raise ValueError("Original board differs from the checked-in version")
    image_path = (filename.parent / data["png"]).resolve()
    if digest(source) != data["sourceSha256"] or digest(image_path) != data["pngSha256"]:
        raise ValueError(f"Stale {kind} receipt")
    with Image.open(image_path) as png:
        size = [config[key] * config["scale"] / 100 for key in ("width", "height")]
        if png.format != "PNG" or list(png.size) != size:
            raise ValueError(f"{kind} dimensions or format mismatch")
        return data, png.convert("RGBA")


def compare(reference, product, output):
    left, a = read_side(reference, "reference")
    right, b = read_side(product, "product")
    if left["tuple"] != right["tuple"]:
        raise ValueError("Capture tuples differ")
    if output.exists():
        raise ValueError("Choose a new output directory")
    w, h = a.size
    diff = ImageChops.difference(a, b)
    mask = diff.getchannel("R")
    for channel in ("G", "B", "A"):
        mask = ImageChops.lighter(mask, diff.getchannel(channel))
    changed = w * h - mask.histogram()[0]
    sheet = Image.new("RGB", (2 * w, h + 28), "white")
    for start, picture, title in ((0, a, "Design reference"), (w, b, "Built product")):
        sheet.paste(picture, (start, 28), picture.getchannel("A"))
        ImageDraw.Draw(sheet).text((start + 4, 5), title, fill="black")
    report = {"tuple": left["tuple"], "reference": left, "product": right,
              "changedPixels": changed, "totalPixels": w * h, "bounds": mask.getbbox()}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as stage:
        folder = Path(stage) / "comparison"
        folder.mkdir()
        sheet.save(folder / "comparison.png")
        mask.save(folder / "difference.png")
        (folder / "result.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        os.rename(folder, output)
    return changed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("reference", "product", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        changed = compare(args.reference, args.product, args.output)
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as exc:
        parser.exit(2, f"Comparison unavailable: {exc}\n")
    print(f"{changed} different pixels")
    raise SystemExit(1 if changed else 0)
