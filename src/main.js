'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch (_) {}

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
function setupUpdater() {
  if (!autoUpdater) return;
  autoUpdater.autoDownload = false;
  autoUpdater.on('checking-for-update', () => sendUpdate('checking'));
  autoUpdater.on('update-available', (info) => sendUpdate('available', { newVersion: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdate('current'));
  autoUpdater.on('download-progress', (pr) => sendUpdate('downloading', { percent: Math.round(pr.percent) }));
  autoUpdater.on('update-downloaded', (info) => sendUpdate('downloaded', { newVersion: info.version }));
  autoUpdater.on('error', (err) => sendUpdate('error', { error: String(err && err.message ? err.message : err) }));
  if (app.isPackaged) setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 3000);
}
app.whenReady().then(() => { createWindow(); setupUpdater(); });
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
ipcMain.handle('check-update', async () => {
  if (!autoUpdater) return { ok: false, error: 'Updater unavailable' };
  if (!app.isPackaged) return { ok: false, error: 'Updates work in the installed app' };
  try { await autoUpdater.checkForUpdates(); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err && err.message ? err.message : err) }; }
});
ipcMain.handle('download-update', async () => {
  if (!autoUpdater) return { ok: false, error: 'Updater unavailable' };
  try { await autoUpdater.downloadUpdate(); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err && err.message ? err.message : err) }; }
});
ipcMain.handle('install-update', async () => {
  if (!autoUpdater) return { ok: false, error: 'Updater unavailable' };
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
  return { ok: true };
});
