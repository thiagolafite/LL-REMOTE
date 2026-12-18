const { app, BrowserWindow, ipcMain, desktopCapturer, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const inputInjector = require('./input-injector');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 860,
    minHeight: 560,
    title: 'LL Remote',
    backgroundColor: '#0f1117',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('get-screen-source-id', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 0, height: 0 }
  });
  return sources.length > 0 ? sources[0].id : null;
});

ipcMain.on('remote-input', (_event, data) => {
  inputInjector.send(data);
});

ipcMain.handle('clipboard-read', () => clipboard.readText());

ipcMain.on('clipboard-write', (_event, text) => {
  if (typeof text === 'string') {
    clipboard.writeText(text);
  }
});

ipcMain.handle('save-received-file', async (_event, { name, dataBase64 }) => {
  const safeName = path.basename(String(name || 'arquivo_recebido'));
  const downloadsDir = app.getPath('downloads');
  let targetPath = path.join(downloadsDir, safeName);
  if (fs.existsSync(targetPath)) {
    const ext = path.extname(safeName);
    const base = path.basename(safeName, ext);
    targetPath = path.join(downloadsDir, `${base}_${Date.now()}${ext}`);
  }
  const buffer = Buffer.from(dataBase64, 'base64');
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
});

app.whenReady().then(() => {
  inputInjector.start();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  inputInjector.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
