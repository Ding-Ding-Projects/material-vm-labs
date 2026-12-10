'use strict';
// Path drop helper, main-process side: confirms a dropped path exists and whether it is a folder
// before the page puts it in a path box. Channel: pathdrop:stat (path) -> { exists, isDir }.
const fs = require('fs');
const path = require('path');

function register(ipcMain) {
  ipcMain.handle('pathdrop:stat', async (_e, p) => {
    if (typeof p !== 'string' || !p || p.length > 4096 || p.includes('\0') || !path.isAbsolute(p)) return { exists: false, isDir: false };
    try { const st = await fs.promises.stat(p); return { exists: true, isDir: st.isDirectory() }; } catch { return { exists: false, isDir: false }; }
  });
}
module.exports = { register };
