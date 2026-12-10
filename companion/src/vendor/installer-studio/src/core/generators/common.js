'use strict';
// Shared helpers for the script generators. The project stores the install
// folder with Inno Setup style constants; each generator maps them to its own.

const { defaultInstallDir, slug } = require('../project');

const ROOTS = {
  '{localappdata}': { nsis: '$LOCALAPPDATA', wix: 'LocalAppDataFolder' },
  '{programfiles}': { nsis: '$PROGRAMFILES64', wix: 'ProgramFiles64Folder' },
  '{userappdata}': { nsis: '$APPDATA', wix: 'AppDataFolder' },
  '{commonappdata}': { nsis: '$PROGRAMDATA', wix: 'CommonAppDataFolder' },
};

// Split "{localappdata}\Programs\My App" into its root constant and the rest.
function splitInstallDir(p) {
  const dir = p.installDir || defaultInstallDir(p);
  const m = /^(\{[a-z]+\})\\?(.*)$/i.exec(dir);
  if (!m || !ROOTS[m[1].toLowerCase()]) throw new Error(`Install folder must start with one of ${Object.keys(ROOTS).join(', ')}`);
  const parts = m[2].split(/[\\/]+/).filter(Boolean);
  if (parts.some(s => s === '..' || s === '.')) throw new Error('Install folder cannot contain . or ..');
  return { root: m[1].toLowerCase(), parts };
}

const win = (s) => String(s).replace(/\//g, '\\');

// A stable, valid identifier for WiX and NSIS labels.
function ident(prefix, s, i) {
  return (prefix + '_' + String(s).replace(/[^A-Za-z0-9_]/g, '_')).slice(0, 60) + '_' + i;
}

// Put the install folder into a value written as "{app}\bin": each literal
// piece goes through the vendor's escape function, {app} becomes its token.
function subApp(value, token, escape) {
  return String(value).split(/\{app\}/i).map((piece) => escape(win(piece))).join(token);
}

// Registry layout for one file association, shared by every vendor so they
// all register the same keys: the extension points at a ProgID that opens
// the main program with the file. Values use {app} for the install folder.
function association(p, a) {
  const progId = `${slug(p.name)}${a.ext}`;
  return {
    root: p.scope === 'machine' ? 'HKLM' : 'HKCU',
    progId,
    extKey: `Software\\Classes\\${a.ext}`,
    openWithKey: `Software\\Classes\\${a.ext}\\OpenWithProgids`,
    progKey: `Software\\Classes\\${progId}`,
    iconKey: `Software\\Classes\\${progId}\\DefaultIcon`,
    commandKey: `Software\\Classes\\${progId}\\shell\\open\\command`,
    description: a.description || `${p.name} file`,
    icon: a.icon ? `{app}\\${win(a.icon)}` : `{app}\\${win(p.mainExe)},0`,
    command: `"{app}\\${win(p.mainExe)}" "%1"`,
  };
}

const ENV_KEY = { user: 'Environment', machine: 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment' };

module.exports = { ROOTS, splitInstallDir, win, ident, subApp, association, ENV_KEY };
