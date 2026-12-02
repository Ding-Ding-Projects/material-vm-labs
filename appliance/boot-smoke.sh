#!/usr/bin/env bash
set -eu
image=$(realpath "$1")
workspace=$(mktemp -d)
trap 'rm -rf -- "$workspace"' EXIT
qemu-img create -q -f qcow2 -F raw -b "$image" "$workspace/smoke.qcow2"
cp /usr/share/OVMF/OVMF_VARS_4M.fd "$workspace/vars.fd"
qemu-system-x86_64 -machine q35 -m 3072 -smp 2 -nographic -monitor none \
    -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd \
    -drive if=pflash,format=raw,file="$workspace/vars.fd" \
    -drive if=virtio,format=qcow2,file="$workspace/smoke.qcow2" \
    -nic user,model=virtio-net-pci -no-reboot >"$workspace/serial.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -rf -- "$workspace"' EXIT
for attempt in $(seq 1 240); do
    if grep -Fq 'Material VM Labs guest runtime ready' "$workspace/serial.log"; then
        echo 'The guest booted and validated its Docker engine and Compose configuration. Server EULA and Minecraft health were not tested.'
        exit 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 5
done
tail -n 50 "$workspace/serial.log"
exit 1
