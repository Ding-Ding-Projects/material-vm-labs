'use strict';
// Squirrel.Windows: the payload goes into a NuGet package under lib\net45,
// then Squirrel.exe --releasify turns it into Setup.exe, a full .nupkg and a
// RELEASES file. Setup.exe installs per user into %LOCALAPPDATA%\<id> with
// no admin prompt and keeps the release folder ready for delta updates.

const { outputBase } = require('../project');

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// NuGet ids allow letters, digits, dots, dashes and underscores. Squirrel also
// uses the id as the install folder name, so keep it plain.
function packageId(p) {
  const id = String((p.squirrel && p.squirrel.id) || p.name).replace(/[^A-Za-z0-9._-]/g, '');
  if (!id) throw new Error('Squirrel needs a package id made of letters and digits');
  return id;
}

// Squirrel compares versions as semantic versions; pad 1 or 1.2 to three parts.
function semver(v) {
  const parts = String(v).split('.');
  while (parts.length < 3) parts.push('0');
  return parts.join('.');
}

// The release folder for a channel. Each channel keeps its own RELEASES
// and its own earlier packages, so deltas never cross channels.
const releaseFolder = (p) => (p.squirrel && p.squirrel.channel ? `squirrel-${p.squirrel.channel}` : 'squirrel');

// Written next to the app when a feed or channel is set, so the app's
// updater can read where to look (Squirrel itself does not store it).
function updateConfig(p) {
  const q = p.squirrel || {};
  if (!q.feedUrl && !q.channel) return null;
  return JSON.stringify({ feedUrl: q.feedUrl, channel: q.channel || 'default', packageId: packageId(p) }, null, 2) + '\n';
}

function generate(p) {
  if (!p.mainExe) throw new Error('Squirrel needs a main program');
  const id = packageId(p);
  const version = semver(p.version);
  const text = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<package xmlns="http://schemas.microsoft.com/packaging/2010/07/nuspec.xsd">',
    '  <metadata>',
    `    <id>${xml(id)}</id>`,
    `    <title>${xml(p.name)}</title>`,
    `    <version>${xml(version)}</version>`,
    `    <authors>${xml(p.publisher || p.name)}</authors>`,
    `    <owners>${xml(p.publisher || p.name)}</owners>`,
    '    <requireLicenseAcceptance>false</requireLicenseAcceptance>',
    `    <description>${xml(p.description || p.name)}</description>`,
    ...(p.squirrel && p.squirrel.releaseNotes ? [`    <releaseNotes>${xml(p.squirrel.releaseNotes)}</releaseNotes>`] : []),
    '  </metadata>',
    '  <files>',
    '    <file src="**" target="lib/net45" exclude="*.nuspec" />',
    '  </files>',
    '</package>',
    '',
  ].join('\r\n');
  return {
    file: `${id}.nuspec`, text, id, version,
    nupkg: `${id}.${version}.nupkg`,
    output: `${outputBase(p)}-squirrel-setup.exe`,
    releaseFolder: releaseFolder(p),
    updateConfig: updateConfig(p),
  };
}

module.exports = { generate, packageId, semver, releaseFolder, updateConfig };
