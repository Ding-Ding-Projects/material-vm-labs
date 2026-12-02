import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


class ComparisonTest(unittest.TestCase):
    def test_cli(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            source = ROOT / "design/canvases/01-material-vm-labs/Main.dc.html"
            image = folder / "fixture.png"
            Image.new("RGBA", (144, 96)).save(image)
            receipt = dict(route="fixture", source=str(source), png=str(image),
                           sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                           pngSha256=hashlib.sha256(image.read_bytes()).hexdigest(),
                           tuple=dict(screen="Main", state="fixture", theme="light", width=144,
                                      height=96, scale=100, locale="en", motionTimeMs=0))
            def write(kind):
                (folder / kind).write_text(json.dumps(dict(receipt, kind=kind)), encoding="utf-8")

            def run(name):
                return subprocess.run([sys.executable, ROOT / "scripts/compare-design.py",
                                       folder / "reference", folder / "product", folder / name],
                                      capture_output=True, text=True)
            write("reference")
            write("product")
            equal = run("equal")
            self.assertEqual(equal.returncode, 0, equal.stderr)
            modified = folder / "modified.png"
            different = Image.open(image).convert("RGBA")
            different.putpixel((3, 2), (5, 0, 0, 0))
            different.save(modified)
            receipt.update(png=str(modified), pngSha256=hashlib.sha256(modified.read_bytes()).hexdigest())
            write("product")
            self.assertEqual(run("changed").returncode, 1)
            report = json.loads((folder / "changed/result.json").read_text())
            self.assertEqual((report["changedPixels"], report["bounds"]), (1, [3, 2, 4, 3]))
            receipt["tuple"]["state"] = "another"
            write("product")
            self.assertEqual(run("mismatch").returncode, 2)
            receipt["pngSha256"] = "0" * 64
            write("product")
            self.assertIn("Stale", run("stale").stderr)


if __name__ == "__main__":
    unittest.main()
