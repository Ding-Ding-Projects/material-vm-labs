import argparse
import hashlib
import json
import lzma
import os
import re
import tempfile
from pathlib import Path


def install(source, user_data):
    receipt_file = source / "image.json"
    if receipt_file.stat().st_size > 65536:
        raise ValueError("Invalid receipt size")
    receipt = json.loads(receipt_file.read_text(encoding="utf-8"))
    arch, version = receipt["arch"], receipt["version"]
    length = receipt["bytes"]
    if (arch not in ("amd64", "arm64") or not isinstance(version, str)
            or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}", version)
            or receipt["format"] != "raw" or type(length) != int
            or not 1024 <= length <= 32 * 1024**3 or length % 512
            or not re.fullmatch("[a-f0-9]{64}", receipt["sha256"])):
        raise ValueError("Unsupported appliance receipt")
    base = user_data / "minecraft-appliances" / version
    base.mkdir(parents=True, exist_ok=True)
    destination = base / arch
    if destination.exists():
        raise FileExistsError(destination)
    with tempfile.TemporaryDirectory(dir=base) as tmp:
        stage = Path(tmp)
        digest = hashlib.sha256()
        image = stage / "server.img"
        with lzma.open(source / "server.img.xz") as compressed, image.open("xb") as raw:
            while block := compressed.read(1024**2):
                if raw.tell() + len(block) > length:
                    raise ValueError("Decompressed image exceeds its recorded length")
                if not raw.tell():
                    if block[510:512] != b"\x55\xaa" or not any(
                        block[i + 4] and int.from_bytes(block[i+8:i+12], "little") > 0
                        and int.from_bytes(block[i+12:i+16], "little") > 0
                        and (int.from_bytes(block[i+8:i+12], "little") +
                             int.from_bytes(block[i+12:i+16], "little")) * 512 <= length
                        for i in (446, 462, 478, 494)
                    ):
                        raise ValueError("No valid disk partition")
                raw.write(block)
                digest.update(block)
        if image.stat().st_size != length or digest.hexdigest() != receipt["sha256"]:
            raise ValueError("Image differs from its checksum receipt")
        receipt_path = stage / "image.json"
        receipt_path.write_text(json.dumps(receipt, indent=2) + "\n")
        destination.mkdir()
        try:
            os.link(image, destination / image.name)
            os.link(receipt_path, destination / receipt_path.name)
        except BaseException:
            for item in (image, receipt_path):
                linked = destination / item.name
                if linked.exists() and linked.samefile(item):
                    linked.unlink()
            destination.rmdir()
            raise
    print(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("user_data", type=Path)
    args = parser.parse_args()
    install(args.source, args.user_data)
