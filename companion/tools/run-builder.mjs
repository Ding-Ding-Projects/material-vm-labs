// run-builder.mjs: runs electron-builder for one companion target.
//   manager   -> single portable exe of the manager (Machines, Runners, Receipts, Media, Build, Docs, Settings)
//   docs      -> single portable exe of the documentation site reader
//   build     -> single portable exe of the build GUI
//   installer -> unsigned Squirrel.Windows installer of the manager (which contains the docs reader and build bay too)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, Platform, Arch } from 'electron-builder';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const version = readFileSync(join(root, '..', 'VERSION'), 'utf8').trim();
const mode = process.argv[2];

const common = {
  directories: { output: `out/${mode}`, buildResources: 'buildResources' },
  files: ['package.json', 'src/**', 'renderer/**', 'generated/**'],
  asar: true,
  // Installer Studio hands these helper files to external programs, which cannot read inside app.asar.
  asarUnpack: ['src/vendor/installer-studio/src/core/helpers/**'],
  npmRebuild: false,
  publish: null
};

const reportResources = [{ from: '../src/MaterialVmLabs', to: 'report-wording', filter: [
  'Private/Common.ps1', 'Private/Golden.ps1', 'Private/GoldenReport.ps1', 'Golden/golden-local-words.mjs'
] }, { from: '../src/api-cli', to: 'api-cli', filter: ['run.mjs'] }, { from: '../collections', to: 'collections', filter: ['*.json'] }];

if (mode === 'manager' || mode === 'installer') {
  for (const resource of reportResources[0].filter) {
    if (!existsSync(join(root, reportResources[0].from, resource))) throw new Error('Required local report backend is missing: ' + resource);
  }
}

const configs = {
  manager: {
    ...common,
    extraResources: reportResources,
    appId: 'com.dingdingprojects.materialvmlabs.manager',
    productName: 'Material VM Labs',
    extraMetadata: { version, main: 'src/manager/main.js' },
    win: { icon: 'icon.ico', signAndEditExecutable: true, target: [{ target: 'portable', arch: ['x64'] }] },
    portable: { artifactName: 'MaterialVmLabs-${version}.exe' }
  },
  docs: {
    ...common,
    appId: 'com.dingdingprojects.materialvmlabs.docs',
    productName: 'Material VM Labs Docs',
    extraMetadata: { version, main: 'src/docs/main.js' },
    win: { signAndEditExecutable: false, target: [{ target: 'portable', arch: ['x64'] }] },
    portable: { artifactName: 'MaterialVmLabs-Docs-${version}.exe' }
  },
  build: {
    ...common,
    appId: 'com.dingdingprojects.materialvmlabs.build',
    productName: 'Material VM Labs Build',
    extraMetadata: { version, main: 'src/build/main.js' },
    win: { signAndEditExecutable: false, target: [{ target: 'portable', arch: ['x64'] }] },
    portable: { artifactName: 'MaterialVmLabs-Build-${version}.exe' }
  },
  installer: {
    ...common,
    extraResources: reportResources,
    appId: 'com.dingdingprojects.materialvmlabs',
    productName: 'MaterialVmLabs',
    extraMetadata: { version, main: 'src/manager/main.js' },
    win: { icon: 'icon.ico', signAndEditExecutable: true, target: [{ target: 'squirrel', arch: ['x64'] }] },
    // Not 'MaterialVmLabs': Setup and uninstall delete the whole folder of this name, and that one holds the lab machines.
    squirrelWindows: { name: 'MaterialVmLabsApp', artifactName: 'MaterialVmLabsSetup.exe', iconUrl: 'https://raw.githubusercontent.com/Ding-Ding-Projects/material-vm-labs/main/companion/icon.ico' }
  }
};

if (!configs[mode]) { console.error(`unknown mode "${mode}"; use manager, docs, build or installer`); process.exit(2); }
const target = mode === 'installer' ? 'squirrel' : 'portable';
console.log(`electron-builder: ${mode} (${target}, unsigned) version ${version}`);
await build({ targets: Platform.WINDOWS.createTarget([target], Arch.x64), config: configs[mode], publish: 'never' });
