const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('llRemote', {
  getScreenSourceId: () => ipcRenderer.invoke('get-screen-source-id'),
  sendInputEvent: (event) => ipcRenderer.send('remote-input', event)
});
