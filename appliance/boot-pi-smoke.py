"""Boot the Raspberry Pi disk's own kernel, DTB, initramfs and root under the Pi 4 model."""
import argparse
import gzip
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path


def cmd(*args):
    return subprocess.check_output(args, text=True).strip()


def smoke(image):
    models = cmd("qemu-system-aarch64", "-machine", "help")
    board = next((b for b in ["raspi4b", "raspi3b"] if re.search("^" + b + r"\s", models, re.M)), None)
    if not board:
        raise RuntimeError("QEMU does not provide a 64-bit Raspberry Pi machine model")
    drive = ["guestfish", "--ro", "--format=raw", "-a", str(image)]
    listing = cmd(*drive, "run", ":", "list-filesystems")
    fats = re.findall(r"^(/dev/[a-z0-9]+): vfat$", listing, re.M)
    roots = re.findall(r"^/dev/[a-z]+(\d+): ext4$", listing, re.M)
    if len(fats) != 1 or len(roots) != 1:
        raise RuntimeError("Unexpected Raspberry Pi boot and root partitions: " + listing)
    boot = [*drive, "-m", fats[0]]
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        # Firmware belongs on the image even though QEMU supplies the board and loads Linux directly.
        dtb = "bcm2711-rpi-4-b.dtb" if board == "raspi4b" else "bcm2710-rpi-3-b.dtb"
        firmware = ["start4.elf", "fixup4.dat"] if board == "raspi4b" else ["start.elf", "fixup.dat"]
        for required in ["config.txt", *firmware, dtb]:
            if cmd(*boot, "is-file", "/" + required) != "true":
                raise RuntimeError("Missing Raspberry Pi boot component " + required)
        for names, dest in [(["vmlinuz", "kernel8.img"], "kernel"), (["initrd.img", "initramfs8"], "initrd"),
                            ([dtb], "board.dtb")]:
            for name in names:
                if cmd(*boot, "is-file", "/" + name) == "true":
                    cmd(*boot, "download", "/" + name, str(work / dest))
                    break
            else:
                raise RuntimeError("Missing boot file from the Pi firmware partition: " + str(names))
        kernel = work / "kernel"
        with kernel.open("rb") as original:
            magic = original.read(2)
        if magic == b"\x1f\x8b":
            kernel = work / "Image"
            with gzip.open(work / "kernel", "rb") as packed, kernel.open("xb") as decoded:
                shutil.copyfileobj(packed, decoded)
        overlay = work / "smoke.qcow2"
        cmd("qemu-img", "create", "-q", "-f", "qcow2", "-F", "raw", "-b", str(image), str(overlay))
        cmd("qemu-img", "resize", "-q", str(overlay), str(1 << (image.stat().st_size - 1).bit_length()))
        serial = work / "serial.log"
        args = ["qemu-system-aarch64", "-M", board, "-display", "none", "-no-reboot",
                "-serial", "file:" + str(serial), "-monitor", "none", "-kernel", str(kernel),
                "-dtb", str(work / "board.dtb"), "-initrd", str(work / "initrd"),
                "-drive", "if=sd,format=qcow2,file=" + str(overlay),
                "-append", "console=ttyAMA0,115200 root=/dev/mmcblk0p" + roots[0] + " rootfstype=ext4 rootwait rw"]
        proc = subprocess.Popen(args)
        try:
            deadline = time.monotonic() + 1200
            with serial.open("a+b") as log:
                log.seek(0)
                tail = b""
                while time.monotonic() < deadline and proc.poll() is None:
                    tail = (tail + log.read())[-32768:]
                    if b"Material VM Labs guest runtime ready" in tail:
                        print(f"{board} emulated kernel and Docker runtime verified; physical firmware boot untested.")
                        return
                    time.sleep(3)
            raise RuntimeError("Raspberry Pi emulation did not reach the guest runtime marker: " +
                               tail[-3000:].decode(errors="replace"))
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("image", type=Path)
    smoke(parser.parse_args().image.resolve())
