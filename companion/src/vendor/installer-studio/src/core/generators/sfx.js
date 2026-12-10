'use strict';
// 7-Zip self-extracting exe: the 7zSD.sfx stub, a config block and a .7z
// archive joined into one file. It extracts to a temporary folder, runs the
// main program and cleans up afterwards, so it suits a portable single exe.

const { outputBase } = require('../project');
const { win } = require('./common');

function config(p) {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return [
    ';!@Install@!UTF-8!',
    `Title="${esc(p.name)} ${esc(p.version)}"`,
    'Progress="yes"',
    `RunProgram="${esc(win(p.mainExe))}"`,
    ';!@InstallEnd@!',
    '',
  ].join('\r\n');
}

function generate(p) {
  if (!p.mainExe) throw new Error('The 7-Zip self-extractor needs a main program to run');
  return { file: `${outputBase(p)}.sfx-config.txt`, text: config(p), output: `${outputBase(p)}-portable.exe` };
}

module.exports = { generate, config };
