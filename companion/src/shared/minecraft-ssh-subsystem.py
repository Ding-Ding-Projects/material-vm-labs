#!/usr/bin/env python3
"""OpenSSH subsystem for explicitly registered, user-owned Minecraft services."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def handle(frame, config, runner=subprocess.run):
    if not isinstance(frame, dict) or set(frame) != {"action", "id", "target"}:
        raise ValueError("invalid frame")
    identifier = frame["id"]
    if not isinstance(identifier, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", identifier):
        raise ValueError("invalid server")
    target = frame["target"]
    action = frame["action"]
    if target not in ("ssh", "ssh-docker") or action not in ("inspect", "start", "stop"):
        raise ValueError("unsupported request")
    if target not in config.get(identifier, []):
        raise ValueError("server target is not registered")
    name = "mvl-minecraft-" + target + "-" + identifier + ".service"
    loaded = runner(["/usr/bin/systemctl", "--user", "show", "-p", "LoadState", "--value", name],
                    stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=3, check=True)
    if loaded.stdout.strip() != "loaded":
        raise ValueError("the registered service is not installed")
    if action != "inspect":
        runner(["/usr/bin/systemctl", "--user", "--no-ask-password", action, name],
               stdin=subprocess.DEVNULL, capture_output=True, timeout=18, check=True)
    status = runner(["/usr/bin/systemctl", "--user", "show", "-p", "ActiveState", "--value", name],
                    stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=3, check=True)
    state = status.stdout.strip()
    if state not in ("active", "inactive", "activating", "deactivating", "failed"):
        raise ValueError("unsupported service state")
    return {"ok": True, "state": state}


if __name__ == "__main__":
    try:
        if os.getuid() == 0:
            raise ValueError("use an unprivileged service account")
        raw = sys.stdin.buffer.readline(2049)
        if len(raw) > 2048 or not raw.endswith(b"\n"):
            raise ValueError("invalid request")
        with (Path.home() / ".config/material-vm-labs/minecraft-servers.json").open("rb") as registry:
            data = registry.read(16385)
            if len(data) > 16384:
                raise ValueError("the registry exceeds the size limit")
            config = json.loads(data)
            if not isinstance(config, dict):
                raise ValueError("invalid registry")
        print(json.dumps(handle(json.loads(raw), config)))
    except (ValueError, TypeError, OSError, subprocess.SubprocessError):
        print(json.dumps({"ok": False}))
