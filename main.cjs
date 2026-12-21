// Electron main process for Hu-Tu-Tu.
// One window, the SmartSpectra IPC bridge (live mode only), and camera access
// for our own local page only. The microphone is never granted.
'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, session, shell, desktopCapturer } = require('electron');

let mainWin = null;

function readMode() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'dist', 'mode.json'), 'utf8')); } catch { return { demo: false }; }
}
const mode = readMode();

function createWindow() {
  const win = mainWin = new BrowserWindow({
    width: 1460,
    height: 900,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#0b1220',
    title: mode.demo ? 'Hu-Tu-Tu (demo data)' : 'Hu-Tu-Tu',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  if (!mode.demo) {
    const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');
    bindSmartSpectraIpc(win);
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
  if (process.env.HUTU_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(() => {
  // Camera only (never the microphone), and only for our own file:// page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    const types = (details && details.mediaTypes) || [];
    const cameraOnly = types.length === 1 && types[0] === 'video';
    const own = url.startsWith('file://');
    // Camera only (never the microphone); screen capture only for "Record demo".
    callback(own && ((permission === 'media' && cameraOnly) || permission === 'display-capture'));
  });

  // "Record demo": capture THIS window only (plus the game's sound on
  // Windows), and only when the player presses Record.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['window'] }).then((sources) => {
      const id = mainWin && mainWin.getMediaSourceId();
      const me = sources.find((x) => x.id === id) || sources.find((x) => /^Hu-Tu-Tu/.test(x.name));
      if (!me) return callback({});
      callback(process.platform === 'win32' ? { video: me, audio: 'loopback' } : { video: me });
    }).catch(() => callback({}));
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
