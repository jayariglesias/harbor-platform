const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  powerMonitor,
  session,
  shell,
} = require('electron');
const path = require('path');
const {
  addDistro,
  canOpenTerminal,
  exportDistro,
  getLiveStatus,
  getStatus,
  inspectNamed,
  listOnlineDistros,
  moveDistro,
  runAction,
} = require('./wsl');
const {
  readMachineShell,
  readSettings,
  shellChoices,
  shellPreference,
  writeSettings,
} = require('./settings');
const {
  closeAllSessions,
  closeDistroSessions,
  closeMissingSessions,
  closeSession,
  openSession,
  resizeSession,
  writeSession,
} = require('./terminal');
const { getAboutInfo, installUpdate } = require('./about');
const {
  attachMenu,
  getMenuModel,
  runCommand,
  setMenuState,
} = require('./menu');
const {
  applyPresence,
  attachTray,
  markQuitting,
  showHarbor,
} = require('./tray');

const ICON_PATH = path.join(__dirname, '../../src/assets/icon.ico');

let mainWindow = null;
let pendingShow = false;

function createWindow() {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0f141c',
    title: 'Harbor',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0f141c',
      symbolColor: '#e8edf5',
      height: 36,
    },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      navigateOnDragDrop: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
    }
  });
  window.loadFile(path.join(__dirname, '../../src/app/index.html'));
  window.once('ready-to-show', () => {
    window.show();
  });
  attachMenu(window);
  attachTray(window, { presence: readSettings().windowPresence });
  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });
  mainWindow = window;
  if (pendingShow) {
    pendingShow = false;
    showHarbor();
  }
}

function broadcast(channel, payload) {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, payload);
  }
}

function senderAllowed(event) {
  return Boolean(
    mainWindow &&
    !mainWindow.isDestroyed() &&
    event.sender === mainWindow.webContents,
  );
}

function assertSender(event) {
  if (!senderAllowed(event)) {
    throw new Error('Harbor rejected that request.');
  }
}

function safeExternalUrl(value) {
  try {
    const parsed = new URL(String(value || ''));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function safeSaveOptions(options = {}) {
  const filters = Array.isArray(options.filters)
    ? options.filters
        .slice(0, 8)
        .map((filter) => ({
          name: String(filter?.name || 'File').slice(0, 40),
          extensions: Array.isArray(filter?.extensions)
            ? filter.extensions
                .map((ext) => String(ext || '').replace(/[^A-Za-z0-9.]/g, ''))
                .filter(Boolean)
                .slice(0, 8)
            : [],
        }))
        .filter((filter) => filter.extensions.length)
    : [];
  return {
    title: String(options.title || 'Save').slice(0, 80),
    defaultPath: String(options.defaultPath || '').slice(0, 240),
    filters,
  };
}

const ACTIONS = new Set([
  'default',
  'folder',
  'open',
  'shutdown',
  'start',
  'stop',
  'unregister',
]);

const MENU_COMMANDS = new Set([
  'about',
  'add',
  'checkUpdates',
  'copy',
  'default',
  'export',
  'find',
  'folder',
  'fullscreen',
  'hide',
  'move',
  'open',
  'openDefault',
  'paste',
  'quit',
  'reconnect',
  'refresh',
  'resetZoom',
  'selectAll',
  'selectWindows',
  'settings',
  'settingsTarget',
  'shutdown',
  'start',
  'stop',
  'unregister',
  'zoomIn',
  'zoomOut',
]);

app.setName('Harbor');
app.setAppUserModelId('com.harbor.desktop');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      pendingShow = true;
      return;
    }
    showHarbor();
  });
}

app.whenReady().then(() => {
  if (!gotLock) {
    return;
  }
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false);
    },
  );
  ipcMain.handle('status', (event) => {
    assertSender(event);
    return getStatus();
  });
  ipcMain.handle('live', (event) => {
    assertSender(event);
    return getLiveStatus();
  });
  ipcMain.handle('inspect', (event, name) => {
    assertSender(event);
    return inspectNamed(name);
  });
  ipcMain.handle('distros:online', (event) => {
    assertSender(event);
    return listOnlineDistros();
  });
  ipcMain.handle('distros:add', (event, payload) => {
    assertSender(event);
    return addDistro(payload || {});
  });
  ipcMain.handle('distros:export', (event, payload) => {
    assertSender(event);
    return exportDistro(payload || {});
  });
  ipcMain.handle('distros:move', async (event, payload) => {
    assertSender(event);
    if (payload?.name) {
      closeSession(payload.name);
    }
    return moveDistro(payload || {});
  });
  ipcMain.handle('dialog:file', async (event, filters) => {
    assertSender(event);
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: safeSaveOptions({ filters }).filters,
    });
    return result.canceled ? '' : result.filePaths[0] || '';
  });
  ipcMain.handle('dialog:folder', async (event) => {
    assertSender(event);
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? '' : result.filePaths[0] || '';
  });
  ipcMain.handle('dialog:save', async (event, options) => {
    assertSender(event);
    const result = await dialog.showSaveDialog(
      mainWindow,
      safeSaveOptions(options || {}),
    );
    return result.canceled ? '' : result.filePath || '';
  });
  ipcMain.handle('action', async (event, action, name) => {
    assertSender(event);
    if (!ACTIONS.has(action)) {
      throw new Error('Unknown action');
    }
    if (action === 'stop' || action === 'unregister') {
      closeSession(name);
    }
    if (action === 'shutdown') {
      closeDistroSessions();
    }
    return runAction(action, name);
  });
  ipcMain.handle('settings:get', (event, target) => {
    assertSender(event);
    if (target !== 'windows' && !/^[A-Za-z0-9._-]+$/.test(target || '')) {
      throw new Error('Unknown settings target');
    }
    const settings = readSettings();
    return {
      ...settings,
      activeShell: shellPreference(target, settings),
      machine: readMachineShell(),
      choices: shellChoices(target),
    };
  });
  ipcMain.handle('settings:set', (event, next) => {
    assertSender(event);
    const saved = writeSettings(next || {});
    applyPresence(saved.windowPresence);
    return saved;
  });
  ipcMain.on('menu:state', (event, next) => {
    if (!senderAllowed(event)) {
      return;
    }
    setMenuState(next || {});
  });
  ipcMain.handle('menu:model', (event) => {
    assertSender(event);
    return getMenuModel();
  });
  ipcMain.on('menu:run', (event, command) => {
    if (!senderAllowed(event) || !MENU_COMMANDS.has(command)) {
      return;
    }
    runCommand(command);
  });
  ipcMain.on('titlebar:overlay', (event, color) => {
    if (!senderAllowed(event)) {
      return;
    }
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    const next = String(color || '');
    if (!/^#[0-9a-fA-F]{6}$/.test(next)) {
      return;
    }
    mainWindow.setTitleBarOverlay({
      color: next,
      symbolColor: '#e8edf5',
      height: 36,
    });
  });
  ipcMain.handle('clipboard:read', async (event) => {
    assertSender(event);
    const text = await clipboard.readText();
    return String(text || '').slice(0, 1000000);
  });
  ipcMain.handle('clipboard:write', async (event, text) => {
    assertSender(event);
    await clipboard.writeText(String(text || '').slice(0, 1000000));
    return { ok: true };
  });
  ipcMain.handle('about:info', (event) => {
    assertSender(event);
    return getAboutInfo();
  });
  ipcMain.handle('about:update', (event) => {
    assertSender(event);
    return installUpdate();
  });
  ipcMain.handle('open-external', async (event, url) => {
    assertSender(event);
    const value = safeExternalUrl(url);
    if (!value) {
      throw new Error('Only http and https links can be opened.');
    }
    await shell.openExternal(value);
    return { ok: true };
  });
  ipcMain.handle('terminal:open', async (event, id, cols, rows) => {
    assertSender(event);
    const allowed = await canOpenTerminal(id);
    if (!allowed.ok) {
      throw new Error(allowed.reason);
    }
    return openSession(id, cols, rows);
  });
  ipcMain.handle('terminal:close', (event, id) => {
    assertSender(event);
    closeSession(id);
    return { ok: true };
  });
  ipcMain.handle('terminal:close-missing', (event, ids) => {
    assertSender(event);
    closeMissingSessions(Array.isArray(ids) ? ids.slice(0, 50) : []);
    return { ok: true };
  });
  ipcMain.handle('terminal:write', (event, id, data) => {
    assertSender(event);
    return writeSession(id, String(data || '').slice(0, 1000000));
  });
  ipcMain.on('terminal:resize', (event, id, cols, rows) => {
    if (!senderAllowed(event)) {
      return;
    }
    resizeSession(id, cols, rows);
  });
  powerMonitor.on('resume', () => {
    broadcast('harbor:resume');
  });
  createWindow();
});

app.on('before-quit', () => {
  markQuitting();
});

app.on('window-all-closed', () => {
  closeAllSessions();
  app.quit();
});
