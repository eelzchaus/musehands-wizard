'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 860,
    minHeight: 600,
    title: 'MuseHands Setup',
    autoHideMenuBar: true,
    backgroundColor: '#eef3f6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  // Dev/QA: MUSEHANDS_SHOT=/path/out.png captures the first screen and exits.
  if (process.env.MUSEHANDS_SHOT) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 800));
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.MUSEHANDS_SHOT, img.toPNG());
      app.quit();
    });
  }
}

function sendUpdate(status, extra = {}) {
  if (win && !win.isDestroyed()) win.webContents.send('update-status', { status, version: app.getVersion(), ...extra });
}
const RELEASES_API = 'https://api.github.com/repos/eelzchaus/musehands-wizard/releases/latest';
function cmpVer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i]||0) !== (pb[i]||0)) return (pa[i]||0) - (pb[i]||0); }
  return 0;
}
let pendingZipUrl = null;
async function checkForUpdate() {
  sendUpdate('checking');
  try {
    const r = await fetch(RELEASES_API, { headers: { 'User-Agent': 'MuseHands-Setup', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const rel = await r.json();
    const zip = (rel.assets || []).find((a) => /-win\.zip$/i.test(a.name));
    if (cmpVer(rel.tag_name, app.getVersion()) > 0 && zip) {
      pendingZipUrl = zip.browser_download_url;
      sendUpdate('available', { newVersion: String(rel.tag_name).replace(/^v/, '') });
    } else sendUpdate('current');
    return { ok: true };
  } catch (err) {
    sendUpdate('error', { error: String(err && err.message ? err.message : err) });
    return { ok: false, error: 'Update check failed' };
  }
}
app.whenReady().then(() => { createWindow(); if (app.isPackaged) setTimeout(() => checkForUpdate(), 3000); });
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.handle('open-external', async (_e, url) => {
  if (!lib.isAllowedExternal(url)) return { ok: false, error: 'Link not allowed' };
  await shell.openExternal(url);
  return { ok: true };
});

ipcMain.handle('scan-lan', async (e) => {
  const hosts = await lib.scanLan((done, total) => {
    if (!e.sender.isDestroyed()) e.sender.send('scan-progress', { done, total });
  });
  return { ok: true, prefixes: lib.localPrefixes(), hosts };
});

// Streaming SSH exec: output chunks go to renderer as 'ssh-output' {id, chunk}
ipcMain.handle('ssh-exec', async (e, opts) => {
  const { id, ...rest } = opts || {};
  if (!rest.host || !rest.username || !rest.command) return { ok: false, error: 'Missing host/username/command' };
  try {
    const r = await lib.sshExec({
      ...rest,
      onData: (chunk) => {
        if (!e.sender.isDestroyed()) e.sender.send('ssh-output', { id, chunk });
      },
    });
    return { ok: r.code === 0, ...r };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('generate-key', async () => {
  try {
    return { ok: true, ...lib.generateKey('musehands') };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('save-text-file', async (_e, { defaultName, content }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(r.filePath, content, { mode: 0o600 });
  return { ok: true, filePath: r.filePath };
});

ipcMain.handle('app-version', async () => ({ version: app.getVersion(), packaged: app.isPackaged }));
ipcMain.handle('check-update', async () => checkForUpdate());
ipcMain.handle('download-update', async () => {
  // Portable zip: no installer / self-update. Open the new zip download;
  // user unzips it and runs the new exe, deletes the old folder.
  if (!pendingZipUrl) return { ok: false, error: 'Check for updates first' };
  await shell.openExternal(pendingZipUrl);
  sendUpdate('download-opened');
  return { ok: true };
});
