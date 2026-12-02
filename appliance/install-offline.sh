#!/bin/bash
# The producer obtains the complete target package closure from signed Ubuntu metadata.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
cd /var/tmp/appliance-debs
if [[ -s SHA256SUMS ]]; then
    sha256sum --strict --check SHA256SUMS
    # Supply actual archives directly. Guest apt never needs to acquire them.
    dpkg --unpack ./*.deb
    dpkg --configure --pending
    while IFS=$'\t' read -r name version; do
        installed=$(dpkg-query -W -f='${Status}\t${Version}' "$name")
        [[ "$installed" == "install ok installed"$'\t'"$version" ]] || {
            printf 'Package %s did not reach expected installed version %s\n' "$name" "$version" >&2
            exit 1
        }
    done < VERSIONS
fi
apt-get --no-download check
audit=$(dpkg --audit)
if [[ -n "$audit" ]]; then
    printf '%s\n' "$audit" >&2
    exit 1
fi
