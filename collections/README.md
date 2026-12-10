# Postman collections

`material-vm-labs.postman_collection.json` is the master collection: every HTTP API Material VM Labs
serves or calls, with tests and an example response per request. `material-vm-labs.postman_environment.json`
holds its variables; the secret ones (`githubToken`, `haToken`) are empty.

The API running machine in the apps ships this collection as its read-only example. Regenerate both
files with `node scripts/build-postman-collection.mjs` after changing an API the app uses; a test
fails when the committed files are out of date.

Run it from the command line with `mvl api run collections/material-vm-labs.postman_collection.json -e collections/material-vm-labs.postman_environment.json --folder "Ollama on this computer"`.
