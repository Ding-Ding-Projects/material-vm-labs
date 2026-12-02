#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() { echo "::error::$1"; exit 1; }
tool="$GITHUB_WORKSPACE/golden/golden-crypto.mjs"
cd "$WORK"

case "$KIND" in
  test)
    seed=$(node -p "require('./out/golden.test.json').seed")
    node "$tool" checktest image.bin 314572800 "$seed" >/dev/null ||
      fail 'The deterministic test image did not match its seed.'
    disk=image.bin
    evidence='Deterministic sample checked byte for byte'
    ;;
  configmgr|exchange)
    rm -f win.iso sql.iso cfg.iso vars.fd
    disk=disk.vmdk
    [ -s "$disk" ] || fail 'The guest did not produce a disk.'
    qemu-img check -f vmdk "$disk" >/dev/null 2>&1 ||
      fail 'The generated VMDK did not pass the image integrity check.'
    evidence='Guest reported readiness and shut down; generated VMDK passed its integrity check'
    ;;
  *) fail 'Unknown image kind.' ;;
esac

bytes=$(stat -c %s "$disk")
sha=$(sha256sum "$disk")
sha=${sha%% *}

if [ "$KIND" != test ]; then
  free=$(df -B1 --output=avail . | tail -1)
  if [ "$free" -lt "$((bytes + 1073741824))" ]; then
    fail 'The runner has insufficient space for the authenticated round trip.'
  fi
  node "$tool" keygen > temporary-key.json
  node -p "require('./temporary-key.json').publicKey" > temporary.pub
  node "$tool" encrypt "$disk" verify-parts temporary.pub >/dev/null 2>&1 ||
    fail 'The generated disk could not be encrypted with the temporary key.'
  rm -- "$disk"
  node -p "require('./temporary-key.json').privateKey" |
    node "$tool" decrypt verify-parts/golden.manifest.json "$disk" --remove-parts >/dev/null 2>&1 ||
    fail 'The temporary encrypted image could not be authenticated.'
  restored_bytes=$(stat -c %s "$disk")
  restored_sha=$(sha256sum "$disk")
  if [ "$restored_bytes" != "$bytes" ] || [ "${restored_sha%% *}" != "$sha" ]; then
    fail 'The restored disk did not match the original size and SHA-256.'
  fi
  evidence="$evidence; authenticated round trip matched size and SHA-256"
fi

printf '## Golden image verification\n\n- Kind: %s\n- Verified: %s\n- Bytes: %s\n- SHA-256: %s\n' \
  "$KIND" "$evidence" "$bytes" "$sha" | tee -a "$GITHUB_STEP_SUMMARY"
