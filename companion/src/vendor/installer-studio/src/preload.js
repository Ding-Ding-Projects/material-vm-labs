'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// An app that embeds the studio passes a channel prefix as --studio-prefix=name: so its channels
// cannot clash with the host's own. The stand-alone app passes none.
const arg = (process.argv || []).find((a) => a.startsWith('--studio-prefix='));
const P = arg && /^--studio-prefix=[a-z][a-z-]*:$/.test(arg) ? arg.slice('--studio-prefix='.length) : '';
const call = (ch) => (...args) => ipcRenderer.invoke(P + ch, ...args);

contextBridge.exposeInMainWorld('studio', {
  newProject: call('project:new'),
  openProject: call('project:open'),
  openPath: call('project:openPath'),
  saveProject: call('project:save'),
  saveAs: call('project:saveAs'),
  importProject: call('project:import'),
  exportProject: call('project:export'),
  exportScripts: call('project:exportScripts'),
  validate: call('project:validate'),
  recent: call('project:recent'),
  expand: call('payload:expand'),
  pickFiles: call('payload:pickFiles'),
  pickFolder: call('payload:pickFolder'),
  pickFile: call('dialog:pickFile'),
  listDir: call('fs:list'),
  drives: call('fs:drives'),
  reveal: call('shell:reveal'),
  openFolder: call('shell:open'),
  toolsStatus: call('tools:status'),
  getTools: call('tools:get'),
  toolsCatalog: call('tools:catalog'),
  signStatus: call('sign:status'),
  toolsFolder: call('tools:folder'),
  toolsRemove: call('tools:remove'),
  build: call('build:run'),
  test: call('test:run'),
  vhdCreate: call('vhd:create'),
  vhdAttach: call('vhd:attach'),
  vhdDetach: call('vhd:detach'),
  vhdSync: call('vhd:sync'),
  vhdPick: call('vhd:pick'),
  stagingFolder: call('staging:open'),
  convertStatus: call('convert:status'),
  convertPick: call('convert:pickInstaller'),
  convertDetect: call('convert:detect'),
  convertRun: call('convert:run'),
  convertDefaultOut: call('convert:defaultOut'),
  // Absolute path of a file dropped from Explorer.
  pathFor: (file) => webUtils.getPathForFile(file),
  onEvent: (fn) => {
    const h = (_e, msg) => fn(msg);
    ipcRenderer.on(P + 'studio:event', h);
    return () => ipcRenderer.removeListener(P + 'studio:event', h);
  },
});
