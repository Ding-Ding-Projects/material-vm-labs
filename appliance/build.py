import argparse
import hashlib
import json
import lzma
import os
import re
import platform
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BASES = {
    "amd64": ("amd64", "28c24ef622e137394a4c48a5f90cc4c3beac80c7cf5c040d453f86e7c87f8e87"),
    "arm64": ("arm64+raspi", "b23371a5c8d02f612c26e7c18cacb81c5a48f968c7c66a2645391320aa94351e"),
}
BASE_URL = "https://cdimage.ubuntu.com/ubuntu/releases/24.04/release/"
LIMIT = 32 * 1024**3


def run(*args, **kwargs):
    return subprocess.run(args, check=True, text=True, **kwargs)


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def build(arch, version, out, cached=None):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", version):
        raise ValueError("Invalid appliance version")
    if platform.machine() not in ({"x86_64", "AMD64"} if arch == "amd64" else {"aarch64", "arm64"}):
        raise ValueError("Build each guest on a matching Linux host for offline package installation")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        stage = Path(tmp)
        suffix, checksum = BASES[arch]
        name = f"ubuntu-24.04.5-preinstalled-server-{suffix}.img.xz"
        source = cached or stage / name
        if cached is None:
            run("curl", "--proto", "=https", "--fail", "--location", "--max-time", "1800",
                "--max-filesize", str(2 * 1024**3), "--output", source, BASE_URL + name)
        if digest(source) != checksum:
            raise ValueError("Base image differs from the pinned Ubuntu release checksum")
        product = stage / "product"
        product.mkdir()
        disk = product / "server.img"
        with lzma.open(source) as compressed, disk.open("xb") as raw:
            while block := compressed.read(1024**2):
                if raw.tell() + len(block) > LIMIT:
                    raise ValueError("Image exceeds the supported size")
                raw.write(block)
        # All filesystem writes target the private staged regular file, through libguestfs.
        common = ["guestfish", "--format=raw", "-a", str(disk)]
        listing = run(*common, "run", ":", "list-filesystems", capture_output=True).stdout
        roots = re.findall(r"^(/dev/[a-z0-9]+): ext4$", listing, re.MULTILINE)
        if len(roots) != 1:
            raise ValueError(f"Expected one Linux root filesystem: {listing}")
        def guest(*commands):
            run(*common, "-m", roots[0], *commands)
        guest("mkdir-p", "/opt/material-vm-labs", ":", "mkdir-p", "/var/lib/cloud/seed/nocloud")
        for local, target in [
            ("compose.yaml", "/opt/material-vm-labs/compose.yaml"),
            ("start-server.sh", "/opt/material-vm-labs/start-server.sh"),
            ("material-minecraft.service", "/etc/systemd/system/material-minecraft.service"),
            ("material-appliance-ready.service", "/etc/systemd/system/material-appliance-ready.service"),
            ("user-data", "/var/lib/cloud/seed/nocloud/user-data"),
        ]:
            guest("upload", str(ROOT / local), target)
        meta = stage / "meta-data"
        meta.write_text("instance-id: material-vm-labs-first-boot\nlocal-hostname: minecraft-appliance\n")
        guest("upload", str(meta), "/var/lib/cloud/seed/nocloud/meta-data")
        # Raspberry Pi firmware and its board-specific boot partition remain in place.
        # Replace vendor cloud-init defaults on boot media wherever a seed already exists.
        for fat in re.findall(r"^(/dev/[a-z0-9]+): vfat$", listing, re.MULTILINE):
            if run(*common, "-m", fat, "is-file", "/user-data", capture_output=True).stdout.strip() == "true":
                run(*common, "-m", fat, "upload", str(ROOT / "user-data"), "/user-data", ":",
                    "upload", str(meta), "/meta-data")
        console = []
        if arch == "amd64":
            console = ["--run-command",
                       "mkdir -p /etc/default/grub.d && "
                       "printf '%s\n' 'GRUB_CMDLINE_LINUX=\"console=tty0 console=ttyS0,115200n8\"' "
                       "> /etc/default/grub.d/99-appliance-console.cfg && update-grub"]
        run("virt-customize", "--format", "raw", "-a", str(disk), "--network",
            "--install", "docker.io,docker-compose-v2", *console,
            "--run-command", "docker --version && docker compose version",
            "--run-command", "systemctl enable docker.service material-minecraft.service material-appliance-ready.service")
        receipt = dict(arch=arch, version=version, format="raw", bytes=disk.stat().st_size,
                       sha256=digest(disk), base=name, baseSha256=checksum)
        (product / "image.json").write_text(json.dumps(receipt, indent=2) + "\n")
        # An existing destination, including an empty one, belongs to its owner.
        out.mkdir()
        try:
            for generated in product.iterdir():
                os.link(generated, out / generated.name)
        except BaseException:
            for generated in product.iterdir():
                linked = out / generated.name
                if linked.exists() and linked.samefile(generated):
                    linked.unlink()
            raise
        print(json.dumps(receipt))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("arch", choices=BASES)
    parser.add_argument("version")
    parser.add_argument("output", type=Path)
    parser.add_argument("--cached", type=Path)
    args = parser.parse_args()
    build(args.arch, args.version, args.output.resolve(), args.cached)
