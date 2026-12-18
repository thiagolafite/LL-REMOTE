const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('llRemote', {
  getScreenSourceId: () => ipcRenderer.invoke('get-screen-source-id'),
  sendInputEvent: (event) => ipcRenderer.send('remote-input', event),
  readClipboardText: () => ipcRenderer.invoke('clipboard-read'),
  writeClipboardText: (text) => ipcRenderer.send('clipboard-write', text),
  saveReceivedFile: (payload) => ipcRenderer.invoke('save-received-file', payload),
  onDeepLinkConnect: (callback) => ipcRenderer.on('deep-link-connect', (_event, data) => callback(data))
});
