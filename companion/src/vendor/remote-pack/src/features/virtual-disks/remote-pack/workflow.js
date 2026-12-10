// The files the temporary repository holds: one workflow and the runner script. Nothing in them names a file, folder, PC
// or person, and the workflow passes only release tags and a byte count as inputs (inputs are public in the run).
import { readFileSync } from 'node:fs';

export const WORKFLOW_PATH = '.github/workflows/pack.yml';
export const SCRIPT_PATH = 'pack.ps1';
const CHECKOUT = 'actions/checkout@11d5960a326750d5838078e36cf38b85af677262';

export function packWorkflow() {
  return `name: pack
on:
  workflow_dispatch:
    inputs:
      input_tag: { required: true, type: string }
      output_tag: { required: true, type: string }
      need_bytes: { required: true, type: string }
permissions:
  contents: write
jobs:
  pack:
    runs-on: windows-latest
    timeout-minutes: 350
    steps:
      - uses: ${CHECKOUT}
        with: { persist-credentials: false }
      - name: Pack
        shell: pwsh
        env:
          PACK_PASSWORD: \${{ secrets.PACK_PASSWORD }}
          GH_TOKEN: \${{ github.token }}
          INPUT_TAG: \${{ inputs.input_tag }}
          OUTPUT_TAG: \${{ inputs.output_tag }}
          NEED_BYTES: \${{ inputs.need_bytes }}
        run: ./pack.ps1
`;
}

export function packScript() { return readFileSync(new URL('./runner/pack.ps1', import.meta.url), 'utf8'); }

/** Public text this job may publish. Used by the guard below and by tests: nothing personal may appear in it. */
export function assertBarePublicText(text, sensitive) {
  for (const value of sensitive) {
    if (typeof value !== 'string' || value.length < 3) continue;
    if (text.toLowerCase().includes(value.toLowerCase())) throw new Error('Public text would carry a file name, folder name or the password.');
  }
  return text;
}
