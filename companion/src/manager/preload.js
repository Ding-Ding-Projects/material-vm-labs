'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('mvl', {
  settings: () => ipcRenderer.invoke('mvl:settings-get'),
  setSettings: (patch) => ipcRenderer.invoke('mvl:settings-set', patch),
  run: (op, params, id, label) => ipcRenderer.invoke('mvl:run', op, params, id, label),
  recovered: () => ipcRenderer.invoke('mvl:recovered'),
  dismissRecovered: (pid) => ipcRenderer.invoke('mvl:recovered-dismiss', pid),
  openShare: (name) => ipcRenderer.invoke('mvl:open-share', name),
  cancel: (id) => ipcRenderer.invoke('mvl:cancel', id),
  receipts: () => ipcRenderer.invoke('mvl:receipts'),
  metas: () => ipcRenderer.invoke('mvl:metas'),
  mediaInfo: () => ipcRenderer.invoke('mvl:media-info'),
  selectServerMedia: () => ipcRenderer.invoke('mvl:select-server-media'),
  shot: (name) => ipcRenderer.invoke('mvl:shot', name),
  copy: (text) => ipcRenderer.invoke('mvl:copy', text),
  reportWording: (clear, mode) => ipcRenderer.invoke('mvl:report-wording', clear, mode),
  openReport: (url) => ipcRenderer.invoke('mvl:open-report', url),
  pickFolder: (opts) => ipcRenderer.invoke('mvl:pick-folder', opts && typeof opts === 'object' ? { title: String(opts.title || ''), defaultPath: String(opts.defaultPath || '') } : undefined),
  goldenFolder: (dir) => ipcRenderer.invoke('mvl:golden-folder', dir),
  openFolder: (which) => ipcRenderer.invoke('mvl:open-folder', which),
  onLine: (cb) => ipcRenderer.on('mvl:line', (_e, p) => cb(p)),
  ghStatus: () => ipcRenderer.invoke('mvl:gh-status'),
  runnerLive: (repos) => ipcRenderer.invoke('mvl:runner-live', repos),
  ghRepos: () => ipcRenderer.invoke('mvl:gh-repos'),
  runnerHost: (p) => ipcRenderer.invoke('mvl:runner-host', p),
  runnerWorkflows: (repo) => ipcRenderer.invoke('mvl:runner-workflows', repo),
  runnerConvert: (p) => ipcRenderer.invoke('mvl:runner-convert', p),
  runnerRunWorkflow: (repo, path) => ipcRenderer.invoke('mvl:runner-run-workflow', repo, path),
  onRunnerStep: (cb) => ipcRenderer.on('mvl:runner-step', (_e, p) => cb(p))
});
contextBridge.exposeInMainWorld('mvlDocs', {
  load: () => ipcRenderer.invoke('docs:data'),
  openExternal: (url) => ipcRenderer.invoke('docs:open-external', url)
});
contextBridge.exposeInMainWorld('mvlBuild', {
  info: () => ipcRenderer.invoke('build:info'),
  start: (action) => ipcRenderer.invoke('build:start', action),
  cancel: () => ipcRenderer.invoke('build:cancel'),
  openFolder: (which) => ipcRenderer.invoke('build:open-folder', which),
  onLine: (cb) => ipcRenderer.on('build:line', (_e, p) => cb(p)),
  onState: (cb) => ipcRenderer.on('build:state', (_e, p) => cb(p))
});
contextBridge.exposeInMainWorld('mvlDimsum', { pick: () => ipcRenderer.invoke('dimsum:pick') });
contextBridge.exposeInMainWorld('mvlSafety', {
  info: () => ipcRenderer.invoke('safety:info'),
  openAppData: () => ipcRenderer.invoke('safety:open-app-data'),
  vaultGet: (k) => ipcRenderer.invoke('safety:vault-get', k),
  vaultSet: (k, v) => ipcRenderer.invoke('safety:vault-set', k, v),
  vaultDelete: (k) => ipcRenderer.invoke('safety:vault-delete', k),
  status: (k) => ipcRenderer.invoke('safety:status', k),
  attempt: (k, ok) => ipcRenderer.invoke('safety:attempt', k, ok),
  challenge: (k, o) => ipcRenderer.invoke('safety:challenge', k, o),
  answer: (k, n, a) => ipcRenderer.invoke('safety:answer', k, n, a),
  forget: (k) => ipcRenderer.invoke('safety:forget', k)
});
contextBridge.exposeInMainWorld('mvlUpdates', {
  state: () => ipcRenderer.invoke('updates:state'), check: () => ipcRenderer.invoke('updates:check'),
  download: () => ipcRenderer.invoke('updates:download'), cancel: () => ipcRenderer.invoke('updates:cancel'),
  restart: (o) => ipcRenderer.invoke('updates:restart', o), later: () => ipcRenderer.invoke('updates:later'),
  setAuto: (on) => ipcRenderer.invoke('updates:set-auto', on), refreshComing: () => ipcRenderer.invoke('updates:coming-refresh'),
  openNotes: () => ipcRenderer.invoke('updates:open-notes'), openBuild: () => ipcRenderer.invoke('updates:open-build'),
  detailState: () => ipcRenderer.invoke('updates:detail-state'), watchDetail: (on) => ipcRenderer.invoke('updates:detail-watch', on),
  selectJob: (id) => ipcRenderer.invoke('updates:detail-select', id), refreshDetail: () => ipcRenderer.invoke('updates:detail-refresh'),
  openDetailLink: (key) => ipcRenderer.invoke('updates:detail-open', key), onDetail: (cb) => ipcRenderer.on('updates:detail', (_e, d) => cb(d)),
  onState: (cb) => ipcRenderer.on('updates:state', (_e, s) => cb(s))
});
contextBridge.exposeInMainWorld('mvlStatusReport', Object.fromEntries(
  ['list','optIn','connect','disconnect','prepare','check','send'].map(method => [method, arg => ipcRenderer.invoke('status-report:'+method,arg)])
));
contextBridge.exposeInMainWorld('mvlPublicStatus', { read: () => ipcRenderer.invoke('public-status:read') });
contextBridge.exposeInMainWorld('mvlReminder', { update: (action, value) => ipcRenderer.invoke('housekeeping:update', action, value) });
contextBridge.exposeInMainWorld('mvlPersonal', {
  schoolRead: () => ipcRenderer.invoke('personal:school-read'),
  schoolWrite: (rec) => ipcRenderer.invoke('personal:school-write', rec),
  onSchoolChanged: (cb) => ipcRenderer.on('personal:school-changed', (_e, r) => cb(r))
});
contextBridge.exposeInMainWorld('mvlBase64', {
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  pick: (mode) => ipcRenderer.invoke('base64:pick', mode),
  encodeBeside: (jobId, filePath, opts) => ipcRenderer.invoke('base64:encode-beside', jobId, filePath, opts),
  decodeBeside: (jobId, filePath, opts) => ipcRenderer.invoke('base64:decode-beside', jobId, filePath, opts),
  control: (jobId, action) => ipcRenderer.invoke('base64:control', jobId, action),
  showInFolder: (p) => ipcRenderer.invoke('base64:show', p),
  onProgress: (cb) => ipcRenderer.on('base64:progress', (_e, d) => cb(d))
});

const sub = (ch) => (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); };
contextBridge.exposeInMainWorld('mvlOllama', { status: () => ipcRenderer.invoke('ollama:status'), system: () => ipcRenderer.invoke('ollama:system'), setOverhead: (g) => ipcRenderer.invoke('ollama:setOverhead', g), list: () => ipcRenderer.invoke('ollama:list'), ps: () => ipcRenderer.invoke('ollama:ps'), show: (m) => ipcRenderer.invoke('ollama:show', m), delete: (m) => ipcRenderer.invoke('ollama:delete', m), copy: (a) => ipcRenderer.invoke('ollama:copy', a), unload: (m) => ipcRenderer.invoke('ollama:unload', m), pull: (m) => ipcRenderer.invoke('ollama:pull', m), chat: (r) => ipcRenderer.invoke('ollama:chat', r), cancel: (id) => ipcRenderer.invoke('ollama:cancel', id), start: () => ipcRenderer.invoke('ollama:start'), install: () => ipcRenderer.invoke('ollama:install'), openDownload: () => ipcRenderer.invoke('ollama:openDownload'), gpu: (f) => ipcRenderer.invoke('ollama:gpu', f), catalog: () => ipcRenderer.invoke('ollama:catalog'), catalogRefresh: () => ipcRenderer.invoke('ollama:catalogRefresh'), catalogCancel: () => ipcRenderer.invoke('ollama:catalogCancel'), variants: (n) => ipcRenderer.invoke('ollama:variants', n), cartLoad: () => ipcRenderer.invoke('ollama:cartLoad'), cartSave: (c) => ipcRenderer.invoke('ollama:cartSave', c), profiles: () => ipcRenderer.invoke('ollama:profiles'), profileSave: (p) => ipcRenderer.invoke('ollama:profileSave', p), profileDelete: (id) => ipcRenderer.invoke('ollama:profileDelete', id), profileRestore: (id) => ipcRenderer.invoke('ollama:profileRestore', id), pick: (k) => ipcRenderer.invoke('ollama:pick', k), preflight: (a) => ipcRenderer.invoke('ollama:preflight', a), launch: (a) => ipcRenderer.invoke('ollama:launch', a), onEvent: sub('ollama:event') });
const MC = ['processStatus', 'restartServer', 'setRestart', 'operatorAction', 'bedrockVersions', 'bedrockCreate', 'openBedrockTerms', 'readPlayers', 'changePlayer', 'sshHosts', 'sshService', 'startContainer', 'listPlugins', 'importPlugin', 'applianceInspect', 'applianceExport', 'applianceHost', 'versions', 'versionInfo', 'paperVersions', 'paperBuilds', 'java', 'targets', 'list', 'create', 'remove', 'readProperties', 'writeProperties', 'eula', 'acceptEula', 'setRuntime', 'start', 'stop', 'kill', 'command', 'backup', 'openFolder', 'openEula', 'extract', 'browse', 'generate', 'cancel'];
contextBridge.exposeInMainWorld('mvlMinecraft', Object.assign(Object.fromEntries(MC.map((a) => [a, (x) => ipcRenderer.invoke('minecraft:' + a, x)])), { onEvent: sub('minecraft:event') }));
contextBridge.exposeInMainWorld('mvlVdisk', { probe: () => ipcRenderer.invoke('vdisk:probe'), run: (a) => ipcRenderer.invoke('vdisk:run', a), preview: (a) => ipcRenderer.invoke('vdisk:preview', a), browse: (a) => ipcRenderer.invoke('vdisk:browse', a), pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } } });
contextBridge.exposeInMainWorld('mvlExtensions', {
  list: () => ipcRenderer.invoke('ext:list'), reload: () => ipcRenderer.invoke('ext:reload'),
  setEnabled: (id, on) => ipcRenderer.invoke('ext:set-enabled', id, on),
  allow: (id, version, permissions) => ipcRenderer.invoke('ext:allow', id, version, permissions),
  master: (off) => ipcRenderer.invoke('ext:master', off),
  run: (id, action, context) => ipcRenderer.invoke('ext:run', id, action, context),
  actionsFor: (hook) => ipcRenderer.invoke('ext:actions-for', hook),
  openFolder: (id) => ipcRenderer.invoke('ext:open-folder', id), pickFolder: () => ipcRenderer.invoke('ext:pick-folder'),
  install: (token, replace) => ipcRenderer.invoke('ext:install', token, replace),
  remove: (id) => ipcRenderer.invoke('ext:remove', id), restoreBuiltins: () => ipcRenderer.invoke('ext:restore-builtins')
});
contextBridge.exposeInMainWorld('mvlEditor', {
  list: () => ipcRenderer.invoke('editor:list'), choose: (key) => ipcRenderer.invoke('editor:choose', key),
  add: () => ipcRenderer.invoke('editor:add'), forgetCustom: () => ipcRenderer.invoke('editor:forget-custom'),
  open: (target, editorKey) => ipcRenderer.invoke('editor:open', target, editorKey),
  pickAndOpen: (folder, editorKey) => ipcRenderer.invoke('editor:pick-and-open', folder, editorKey),
  downloadVsCode: () => ipcRenderer.invoke('editor:download-vscode')
});
contextBridge.exposeInMainWorld('mvlGuidance', { provenance: () => ipcRenderer.invoke('guidance:provenance') });

contextBridge.exposeInMainWorld('mvlLocations', {
  read: () => ipcRenderer.invoke('locations:read'),
  history: kind => ipcRenderer.invoke('locations:history', kind),
  restore: (kind,id) => ipcRenderer.invoke('locations:restore',kind,id),
  initialPreferences: () => ipcRenderer.sendSync('locations:initial-preferences'),
  savePreferences: update => ipcRenderer.invoke('locations:preferences-save', update),
  readAppearance: () => ipcRenderer.invoke('locations:appearance-read'),
  saveAppearance: value => ipcRenderer.invoke('locations:appearance-save', value),
  exportAppearance: value => ipcRenderer.invoke('locations:appearance-export', value),
  choose: (kind, mode, lang) => ipcRenderer.invoke('locations:choose', kind, mode, lang),
  reset: (kind, mode, lang) => ipcRenderer.invoke('locations:reset', kind, mode, lang),
  cancel: () => ipcRenderer.invoke('locations:cancel'),
  restartOnClose: () => ipcRenderer.invoke('locations:restart-on-close'),
  removePrevious: () => ipcRenderer.invoke('locations:remove-previous')
});

// Scheduled settings: external sources are read in the main process; a token is sealed there and never comes back.
contextBridge.exposeInMainWorld('mvlSources', { check: (a) => ipcRenderer.invoke('sources:check', a), setToken: (a) => ipcRenderer.invoke('sources:set-token', a), forgetToken: (id) => ipcRenderer.invoke('sources:forget-token', id), hasToken: (id) => ipcRenderer.invoke('sources:has-token', id) });
contextBridge.exposeInMainWorld('mvlRemotePack', { call: (action, payload) => ipcRenderer.invoke('remotepack:call', action, payload), onEvent: (fn) => { const h = (_e, m) => fn(m); ipcRenderer.on('remotepack:event', h); return () => ipcRenderer.removeListener('remotepack:event', h); } });
contextBridge.exposeInMainWorld('mvlPathDrop', { pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } }, stat: (p) => ipcRenderer.invoke('pathdrop:stat', p) });
contextBridge.exposeInMainWorld('mvlWebApp', { docker: () => ipcRenderer.invoke('webapp:docker'), deploy: (a) => ipcRenderer.invoke('webapp:deploy', a), deployments: (a) => ipcRenderer.invoke('webapp:deployments', a), rollback: (a) => ipcRenderer.invoke('webapp:rollback', a), stop: (a) => ipcRenderer.invoke('webapp:stop', a), cancel: () => ipcRenderer.invoke('webapp:cancel'), gitSave: (a) => ipcRenderer.invoke('webapp:git-save', a), gitLog: (a) => ipcRenderer.invoke('webapp:git-log', a), gitShow: (a) => ipcRenderer.invoke('webapp:git-show', a), onEvent: (fn) => { const h = (_e, m) => fn(m); ipcRenderer.on('webapp:event', h); return () => ipcRenderer.removeListener('webapp:event', h); } });
contextBridge.exposeInMainWorld('mvlInstallerStudio', { status: () => ipcRenderer.invoke('installer-studio-host:status'), open: () => ipcRenderer.invoke('installer-studio-host:open') });
// Public builder: GitHub work runs in the main process; a typed token goes to gh's standard input and never comes back.
contextBridge.exposeInMainWorld('mvlPublicBuilder', { call: (action, payload) => ipcRenderer.invoke('publicbuilder:call', action, payload), onEvent: (fn) => { const h = (_e, m) => fn(m); ipcRenderer.on('publicbuilder:event', h); return () => ipcRenderer.removeListener('publicbuilder:event', h); } });
contextBridge.exposeInMainWorld('mvlApi', {
  state: () => ipcRenderer.invoke('api:state'), saveCollection: (c) => ipcRenderer.invoke('api:save-collection', c), deleteCollection: (id) => ipcRenderer.invoke('api:delete-collection', id),
  saveEnvironment: (e) => ipcRenderer.invoke('api:save-environment', e), deleteEnvironment: (id) => ipcRenderer.invoke('api:delete-environment', id), setActiveEnvironment: (id) => ipcRenderer.invoke('api:set-active-environment', id),
  saveGlobals: (g) => ipcRenderer.invoke('api:save-globals', g), saveSettings: (s) => ipcRenderer.invoke('api:save-settings', s), trustScripts: (id) => ipcRenderer.invoke('api:trust-scripts', id),
  clearHistory: () => ipcRenderer.invoke('api:clear-history'), clearCookies: (d) => ipcRenderer.invoke('api:clear-cookies', d),
  send: (a) => ipcRenderer.invoke('api:send', a), cancel: (k) => ipcRenderer.invoke('api:cancel', k), oauth2Token: (a) => ipcRenderer.invoke('api:oauth2-token', a), oauth2Forget: (a) => ipcRenderer.invoke('api:oauth2-forget', a),
  snippet: (a) => ipcRenderer.invoke('api:snippet', a), import: (a) => ipcRenderer.invoke('api:import', a), export: (a) => ipcRenderer.invoke('api:export', a), exportEnvironment: (id) => ipcRenderer.invoke('api:export-environment', id),
  openFile: (a) => ipcRenderer.invoke('api:open-file', a), saveFile: (a) => ipcRenderer.invoke('api:save-file', a),
  run: (a) => ipcRenderer.invoke('api:run', a), runCancel: () => ipcRenderer.invoke('api:run-cancel'), onRunEvent: (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on('api:run-event', h); return () => ipcRenderer.removeListener('api:run-event', h); },
  mockStart: (a) => ipcRenderer.invoke('api:mock-start', a), mockStop: (id) => ipcRenderer.invoke('api:mock-stop', id), mocks: () => ipcRenderer.invoke('api:mocks'), onMockHit: (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on('api:mock-hit', h); return () => ipcRenderer.removeListener('api:mock-hit', h); },
  copyExample: () => ipcRenderer.invoke('api:copy-example'), exampleEnvironment: () => ipcRenderer.invoke('api:example-environment'),
  protos: () => ipcRenderer.invoke('api:protos'), protoAdd: (a) => ipcRenderer.invoke('api:proto-add', a), protoRemove: (id) => ipcRenderer.invoke('api:proto-remove', id), grpcCall: (a) => ipcRenderer.invoke('api:grpc-call', a), grpcCancel: (k) => ipcRenderer.invoke('api:grpc-cancel', k), onGrpcEvent: (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on('api:grpc-event', h); return () => ipcRenderer.removeListener('api:grpc-event', h); },
  hostsSave: (l) => ipcRenderer.invoke('api:hosts-save', l), pickIdentity: () => ipcRenderer.invoke('api:pick-identity'), remoteRun: (a) => ipcRenderer.invoke('api:remote-run', a), remoteBuild: (a) => ipcRenderer.invoke('api:remote-build', a), remoteDisposeAll: (a) => ipcRenderer.invoke('api:remote-dispose-all', a), remoteCancel: (id) => ipcRenderer.invoke('api:remote-cancel', id), remoteLogs: () => ipcRenderer.invoke('api:remote-logs'), remoteLog: (id) => ipcRenderer.invoke('api:remote-log', id), remoteOpenLog: (id) => ipcRenderer.invoke('api:remote-open-log', id), onRemoteEvent: (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on('api:remote-event', h); return () => ipcRenderer.removeListener('api:remote-event', h); },
  socketOpen: (a) => ipcRenderer.invoke('api:socket-open', a), socketSend: (a) => ipcRenderer.invoke('api:socket-send', a), socketSubscribe: (a) => ipcRenderer.invoke('api:socket-subscribe', a), socketClose: (id) => ipcRenderer.invoke('api:socket-close', id), onSocketEvent: (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on('api:socket-event', h); return () => ipcRenderer.removeListener('api:socket-event', h); }
});
contextBridge.exposeInMainWorld('mvlProblemLog', { call: (action, payload) => ipcRenderer.invoke('problemlog:call', action, payload) });
