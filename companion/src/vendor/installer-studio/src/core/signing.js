'use strict';
// Code signing with signtool from the Windows SDK. The certificate comes from
// the current user's certificate store (by thumbprint) or from a .pfx file.
// A .pfx password is never saved in the project: it is read from an
// environment variable or typed in the app for one build, and every log line
// that might echo it is masked.
const fs = require('fs');
const path = require('path');

function findSigntool(custom) {
  if (custom && fs.existsSync(custom)) return custom;
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const bin = path.join(pf86, 'Windows Kits', '10', 'bin');
  let versions = [];
  try { versions = fs.readdirSync(bin).filter((v) => /^\d+\.\d+\.\d+\.\d+$/.test(v)); } catch { /* no SDK */ }
  const num = (v) => v.split('.').map(Number);
  versions.sort((a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; });
  for (const v of versions) {
    const f = path.join(bin, v, 'x64', 'signtool.exe');
    if (fs.existsSync(f)) return f;
  }
  const kit = path.join(pf86, 'Windows Kits', '10', 'App Certification Kit', 'signtool.exe');
  return fs.existsSync(kit) ? kit : '';
}

// The arguments after "signtool", without the file to sign.
function signArgs(sign, password, pfxPath) {
  const a = ['sign', '/fd', 'SHA256'];
  if (sign.mode === 'pfx') {
    a.push('/f', pfxPath);
    if (password) a.push('/p', password);
  } else {
    a.push('/sha1', sign.thumbprint.replace(/\s/g, ''));
  }
  if (sign.timestamp) a.push('/tr', sign.timestamp, '/td', 'SHA256');
  if (sign.description) a.push('/d', sign.description);
  return a;
}

// Quote one argument for a Windows command line (Inno, NSIS and Squirrel
// take the whole sign command as a single string).
const quote = (s) => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
const commandLine = (exe, args) => [quote(exe), ...args.map(quote)].join(' ');

function password(sign, typed) {
  if (sign.mode !== 'pfx') return '';
  return typed || process.env[sign.passwordEnv || 'INSTALLER_STUDIO_SIGN_PASSWORD'] || '';
}

// Replaces the password in any text before it reaches a log.
function masker(secret) {
  if (!secret) return (s) => s;
  return (s) => String(s).split(secret).join('********');
}

// True when the file carries an Authenticode signature block (the PE
// certificate table is not empty). For .msi files this checks for the
// DigitalSignature stream name instead.
function hasSignature(file) {
  const b = fs.readFileSync(file);
  if (/\.msi$/i.test(file)) return b.includes(Buffer.from('\u0005DigitalSignature', 'utf16le'));
  if (b.readUInt16LE(0) !== 0x5a4d) return false;
  const pe = b.readUInt32LE(0x3c);
  const magic = b.readUInt16LE(pe + 24);
  const dirs = pe + 24 + (magic === 0x20b ? 112 : 96);
  return b.readUInt32LE(dirs + 4 * 8 + 4) > 0;
}

module.exports = { findSigntool, signArgs, commandLine, password, masker, hasSignature };
