const { app, BrowserWindow, screen, ipcMain, globalShortcut } = require('electron');
const path = require('path');
const pty = require('node-pty');

let mainWindow = null;
let ptyProcess = null;
let isPinned = false;

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 420;
const MIN_WIDTH = 360;
const MIN_HEIGHT = 200;

function getBottomRightPosition(width, height) {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - width,
    y: workArea.y + workArea.height - height,
  };
}

function snapToBottomRight() {
  if (!mainWindow) return;
  const [width, height] = mainWindow.getSize();
  const { x, y } = getBottomRightPosition(width, height);
  mainWindow.setPosition(x, y);
}

function createWindow() {
  const { x, y } = getBottomRightPosition(DEFAULT_WIDTH, DEFAULT_HEIGHT);

  mainWindow = new BrowserWindow({
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    x,
    y,
    frame: false,
    resizable: true,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    skipTaskbar: false,
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Re-anchor to bottom-right on resize
  mainWindow.on('resize', () => {
    snapToBottomRight();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (ptyProcess) {
      ptyProcess.kill();
      ptyProcess = null;
    }
  });
}

function spawnPty() {
  const shell = 'powershell.exe';
  const cols = 80;
  const rows = 24;

  ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: process.env.USERPROFILE || process.env.HOME,
    env: process.env,
  });

  ptyProcess.onData((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('terminal:data', data);
    }
  });

  ptyProcess.onExit(({ exitCode }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('terminal:exit', exitCode);
    }
  });

  // Wait for shell to initialize, then launch claude
  setTimeout(() => {
    if (ptyProcess) {
      ptyProcess.write('claude --continue\r');
    }
  }, 500);
}

function setupIpc() {
  ipcMain.on('terminal:input', (_event, data) => {
    if (ptyProcess) {
      ptyProcess.write(data);
    }
  });

  ipcMain.on('terminal:resize', (_event, { cols, rows }) => {
    if (ptyProcess) {
      try {
        ptyProcess.resize(cols, rows);
      } catch {
        // Ignore resize errors (e.g., process already exited)
      }
    }
  });

  ipcMain.on('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.on('window:close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.on('window:toggle-pin', () => {
    if (!mainWindow) return;
    isPinned = !isPinned;
    mainWindow.setAlwaysOnTop(isPinned);
    mainWindow.webContents.send('window:pin-changed', isPinned);
  });
}

app.whenReady().then(() => {
  createWindow();
  spawnPty();
  setupIpc();

  // Global hotkey to toggle always-on-top
  globalShortcut.register('Ctrl+Shift+F12', () => {
    if (!mainWindow) return;
    isPinned = !isPinned;
    mainWindow.setAlwaysOnTop(isPinned);
    mainWindow.webContents.send('window:pin-changed', isPinned);
  });

  // Re-snap on display changes (resolution change, monitor added/removed)
  screen.on('display-metrics-changed', () => {
    snapToBottomRight();
  });
});

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll();
  if (ptyProcess) {
    ptyProcess.kill();
    ptyProcess = null;
  }
  app.quit();
});
