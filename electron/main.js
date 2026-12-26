// 万域争锋 · Electron 桌面外壳（替代 启动万域争锋.bat 的 --app 窗口启动方式）
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const http = require('http');

const RELAY_PING = 'http://127.0.0.1:8095/api/vault/ping';

function pingRelay() {
  return new Promise((resolve) => {
    const req = http.get(RELAY_PING, { timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function ensureRelay() {
  // 端口已被本机核心服务占用时不再重复启动（vault-relay 冲突时会直接退出进程）
  if (await pingRelay()) return;
  try {
    require(path.join(__dirname, '..', 'vault-relay.js'));
  } catch (e) {
    console.error('vault-relay start failed:', e);
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: '万域争锋',
    icon: path.join(__dirname, '..', 'game.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#0b1110',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  // 外部链接一律交给系统浏览器
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(async () => {
    await ensureRelay();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => app.quit());
}
