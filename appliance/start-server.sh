#!/bin/bash
set -eu
cd /opt/material-vm-labs
if [[ -b /dev/disk/by-label/MVLSETUP && ! -f server.env ]]; then
  mount_dir=$(mktemp -d)
  mount -o ro,nosuid,nodev,noexec /dev/disk/by-label/MVLSETUP "$mount_dir"
  trap 'umount "$mount_dir"; rmdir "$mount_dir"' EXIT
  if [[ -f "$mount_dir/eula.txt" && -f "$mount_dir/version.txt" ]]; then
    ver=$(cat "$mount_dir/version.txt")
    if grep -Fxq 'eula=true' "$mount_dir/eula.txt" && [[ "$ver" =~ ^[0-9a-zA-Z][0-9a-zA-Z._-]{0,79}$ ]]; then
      umask 077
      printf 'ACCEPT_EULA=TRUE\nMC_VERSION=%s\n' "$ver" > server.env
    fi
  fi
fi
if [[ ! -f server.env ]]; then
  echo 'Setup media with the owner-selected version and existing EULA decision is required.'
  exit 0
fi
exec docker compose --env-file server.env up --detach --wait --wait-timeout 600
