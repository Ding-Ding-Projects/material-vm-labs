'use strict';
// Runtime prerequisites a setup can check before it installs anything. Each
// one is a registry test that Microsoft documents for detecting the runtime,
// plus the page where the person can get it. Setup does not download or run
// the runtime itself; it stops with a clear message and the link.

const PREREQS = {
  netfx48: {
    name: '.NET Framework 4.8',
    url: 'https://go.microsoft.com/fwlink/?linkid=2088631',
    // Release 528040 or higher means 4.8 or later is installed.
    reg: { root: 'HKLM', key: 'SOFTWARE\\Microsoft\\NET Framework Setup\\NDP\\v4\\Full', name: 'Release', type: 'dword', min: 528040 },
  },
  vcredist: {
    name: 'Visual C++ 2015-2022 Redistributable (x64)',
    url: 'https://aka.ms/vs/17/release/vc_redist.x64.exe',
    reg: { root: 'HKLM', key: 'SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64', name: 'Installed', type: 'dword', min: 1 },
  },
  webview2: {
    name: 'Microsoft Edge WebView2 Runtime',
    url: 'https://go.microsoft.com/fwlink/p/?LinkId=2124703',
    // Installed per machine (32-bit view) or per user; "pv" holds the version.
    reg: { type: 'version', keys: [
      { root: 'HKLM', key: 'SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', name: 'pv' },
      { root: 'HKCU', key: 'Software\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', name: 'pv' },
    ] },
  },
};

// Minimum Windows builds for the launch condition.
const WINDOWS = { '10': { build: 10240, label: 'Windows 10' }, '11': { build: 22000, label: 'Windows 11' } };

const message = (pr) => `${pr.name} is required. Get it from ${pr.url} and run setup again.`;

module.exports = { PREREQS, WINDOWS, message };
