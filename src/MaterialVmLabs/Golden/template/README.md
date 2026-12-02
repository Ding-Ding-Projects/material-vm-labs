# Encrypted lab golden images

This repository was set up by [Material VM Labs](https://github.com/Ding-Ding-Projects/material-vm-labs)
to build lab golden images on GitHub-hosted runners.

- The workflow in `.github/workflows/golden-image.yml` builds an image and encrypts it to the owner's
  public key, stored as the `MVL_GOLDEN_PUBLIC_KEY` secret. The matching private key never leaves the
  owner's PC, so nobody else, including the runner, can open what is published here.
- Only ciphertext is published, as packages in the GitHub Container Registry. Each image is split into
  parts sealed with AES-256-GCM; any changed, swapped or missing part is refused when it is opened.
- Windows builds generate a temporary setup credential on the runner. Each installed lab sets its
  own credential locally. Published reports use the original wording.
- `golden/golden-crypto.mjs` is the encryption script. Its source and format are documented in the
  Material VM Labs repository.

The app replaces these files when it sets the repository up again, so edit them there instead.
