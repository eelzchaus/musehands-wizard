'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wizard', {
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  scanLan: () => ipcRenderer.invoke('scan-lan'),
  onScanProgress: (cb) => ipcRenderer.on('scan-progress', (_e, d) => cb(d)),
  sshExec: (opts) => ipcRenderer.invoke('ssh-exec', opts),
  onSshOutput: (cb) => ipcRenderer.on('ssh-output', (_e, d) => cb(d)),
  generateKey: () => ipcRenderer.invoke('generate-key'),
  saveTextFile: (defaultName, content) => ipcRenderer.invoke('save-text-file', { defaultName, content }),
});
