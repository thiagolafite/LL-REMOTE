const { app, BrowserWindow, ipcMain, desktopCapturer, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const inputInjector = require('./input-injector');

let mainWindow = null;
let pendingDeepLink = null;

function parseDeepLink(argv) {
  const raw = argv.find((arg) => typeof arg === 'string' && arg.startsWith('llremote://'));
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const id = (parsed.searchParams.get('id') || '').replace(/\D/g, '');
    const pass = parsed.searchParams.get('pass') || '';
    if (id.length === 9) return { id, pass };
  } catch {}
  return null;
}

if (!app.isDefaultProtocolClient('llremote')) {
  app.setAsDefaultProtocolClient('llremote');
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      const linkData = parseDeepLink(argv);
      if (linkData) {
        mainWindow.webContents.send('deep-link-connect', linkData);
      }
    }
  });
}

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

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingDeepLink) {
      mainWindow.webContents.send('deep-link-connect', pendingDeepLink);
      pendingDeepLink = null;
    }
  });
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
  pendingDeepLink = parseDeepLink(process.argv);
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
