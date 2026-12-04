#!/usr/bin/env python3
"""vendor-icon-font.py: makes the bundled Material Symbols Rounded subset the apps and the site use.

    python3 scripts/vendor-icon-font.py <material-symbols-0.49.0.tgz> [--write|--check]

The package tarball comes from the npm registry at the version and SHA-256 pinned in
dependencies.json (the "vendored" entry named material-symbols). This script refuses any other
file. It keeps only the icons named in companion/renderer/shared/fonts/material-symbols-rounded.json,
pins the grade axis at 0 and the optical size at 24, keeps weight 400 to 600 and the fill axis, and
writes companion/renderer/shared/fonts/MaterialSymbolsRounded-subset.woff2. Icons are drawn by
ligature (the icon's name as text) and by their private-use code point. --check rebuilds in memory
and fails when the committed font or its recorded digest differs. Needs fontTools 4.67.0 and
Brotli 1.2.1 (pip install fonttools==4.67.0 brotli==1.2.1). Nothing it reads is committed except
the output font, the licence and the provenance file.
"""
import hashlib
import io
import json
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / 'companion' / 'renderer' / 'shared' / 'fonts'
PROVENANCE = FONTS / 'material-symbols-rounded.json'
OUTPUT = FONTS / 'MaterialSymbolsRounded-subset.woff2'
LICENCE = FONTS / 'LICENSE-Material-Symbols.txt'
MEMBER = 'package/material-symbols-rounded.woff2'
LICENCE_MEMBER = 'package/LICENSE'


def fail(msg):
    print('problem: ' + msg, file=sys.stderr)
    sys.exit(1)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def main(argv):
    if len(argv) < 1 or (len(argv) > 1 and argv[1] not in ('--write', '--check')):
        fail('usage: python3 scripts/vendor-icon-font.py <material-symbols tarball> [--write|--check]')
    mode = argv[1] if len(argv) > 1 else '--check'
    try:
        import fontTools
        from fontTools import subset
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
        import brotli  # noqa: F401  (woff2 needs it)
    except ImportError as e:
        fail(f'{e}. Install the pinned tools: pip install fonttools==4.67.0 brotli==1.2.1')

    deps = json.loads((ROOT / 'dependencies.json').read_text(encoding='utf-8'))
    pin = next((v for v in deps.get('vendored', []) if v.get('name') == 'material-symbols'), None)
    if not pin:
        fail('dependencies.json has no vendored entry named material-symbols')
    prov = json.loads(PROVENANCE.read_text(encoding='utf-8'))
    if fontTools.version != prov['tools']['fonttools']:
        fail(f"fontTools {fontTools.version} is installed; the provenance records {prov['tools']['fonttools']}")

    tgz = Path(argv[0]).read_bytes()
    if sha256(tgz) != pin['sha256']:
        fail(f"{argv[0]} has SHA-256 {sha256(tgz)}; dependencies.json records {pin['sha256']}. Nothing was written.")
    with tarfile.open(fileobj=io.BytesIO(tgz), mode='r:gz') as tar:
        source = tar.extractfile(MEMBER).read()
        licence = tar.extractfile(LICENCE_MEMBER).read()

    names = prov['icons']
    if len(set(names)) != len(names) or names != sorted(names):
        fail('the icon list must be sorted and have no duplicates')

    font = TTFont(io.BytesIO(source), recalcTimestamp=False)
    cmap = font.getBestCmap()
    ascii_glyphs = {g: chr(cp) for cp, g in cmap.items() if cp < 128}
    by_name = {}
    for lookup in font['GSUB'].table.LookupList.Lookup:
        for st in lookup.SubTable:
            if st.LookupType == 7:
                st = st.ExtSubTable
            for first, ligs in getattr(st, 'ligatures', {}).items():
                for lig in ligs:
                    try:
                        by_name[''.join(ascii_glyphs[c] for c in [first] + lig.Component)] = lig.LigGlyph
                    except KeyError:
                        pass
    missing = [n for n in names if n not in by_name]
    if missing:
        fail('these icons are not in Material Symbols ' + pin['version'] + ': ' + ', '.join(missing))
    keep = [by_name[n] for n in names]
    code_of = {g: cp for cp, g in cmap.items()}
    unicodes = [code_of[g] for g in keep if g in code_of] + [ord(c) for c in 'abcdefghijklmnopqrstuvwxyz0123456789_']

    opts = subset.Options()
    opts.layout_features = ['rlig', 'rclt', 'liga']
    opts.layout_closure = False  # keep only the ligatures whose icon is kept
    opts.hinting = False
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(glyphs=keep, unicodes=unicodes)
    sub.subset(font)
    limits = {k: (tuple(v) if isinstance(v, list) else v) for k, v in prov['axes'].items()}
    font = instancer.instantiateVariableFont(font, limits)
    font.recalcTimestamp = False  # keep the source timestamp so a rebuild is byte-identical
    font.flavor = 'woff2'
    buf = io.BytesIO()
    font.save(buf)
    out = buf.getvalue()

    if mode == '--write':
        OUTPUT.write_bytes(out)
        LICENCE.write_bytes(licence)
        prov['output'] = {'file': OUTPUT.name, 'bytes': len(out), 'sha256': sha256(out)}
        prov['licenceSha256'] = sha256(licence)
        PROVENANCE.write_text(json.dumps(prov, indent=2) + '\n', encoding='utf-8')
        print(f'wrote {OUTPUT.name}: {len(names)} icons, {len(out)} bytes, SHA-256 {sha256(out)}')
        return
    problems = []
    if not OUTPUT.exists() or sha256(OUTPUT.read_bytes()) != sha256(out):
        problems.append(f'{OUTPUT.name} differs from a fresh build')
    if prov.get('output', {}).get('sha256') != sha256(out):
        problems.append('the recorded output digest differs from a fresh build')
    if not LICENCE.exists() or LICENCE.read_bytes() != licence:
        problems.append('the licence file differs from the package')
    if problems:
        fail('; '.join(problems) + '. Run with --write and commit the result.')
    print(f'{OUTPUT.name} matches a fresh build: {len(names)} icons, {len(out)} bytes.')


if __name__ == '__main__':
    main(sys.argv[1:])
