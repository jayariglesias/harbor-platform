const { app, Menu } = require('electron');

let mainWindow = null;
let menuState = {
  busy: false,
  target: 'windows',
  distro: null,
  terminalReady: false,
};

function send(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('harbor:menu', command);
  }
}

function item(label, command, extra = {}) {
  return {
    label,
    command,
    enabled: extra.enabled !== false,
    accelerator: extra.accelerator || '',
  };
}

function separator() {
  return { type: 'separator' };
}

function menuModel() {
  const distro = menuState.distro;
  const busy = Boolean(menuState.busy);
  const hasDistro = Boolean(distro);
  const running = distro?.state === 'Running';
  const changing =
    distro?.state === 'Installing' || distro?.state === 'Uninstalling';
  const terminalReady = Boolean(menuState.terminalReady);
  const idle = !busy;

  return [
    {
      id: 'file',
      label: 'File',
      items: [
        item('Add distro…', 'add', {
          accelerator: 'Ctrl+N',
          enabled: idle,
        }),
        item('Open default', 'openDefault', { enabled: idle }),
        separator(),
        item('Settings…', 'settings', {
          accelerator: 'Ctrl+,',
          enabled: idle,
        }),
        separator(),
        item('Exit', 'quit'),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        item('Copy', 'copy', {
          accelerator: 'Ctrl+Shift+C',
          enabled: terminalReady,
        }),
        item('Paste', 'paste', {
          accelerator: 'Ctrl+Shift+V',
          enabled: terminalReady,
        }),
        item('Select all', 'selectAll', {
          accelerator: 'Ctrl+Shift+A',
          enabled: terminalReady,
        }),
        separator(),
        item('Reconnect terminal', 'reconnect', {
          enabled: idle && terminalReady,
        }),
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        item('Refresh', 'refresh', {
          accelerator: 'F5',
          enabled: idle,
        }),
        item('Find distro', 'find', {
          accelerator: 'Ctrl+F',
        }),
        separator(),
        item('Windows', 'selectWindows'),
        separator(),
        item('Actual size', 'resetZoom', { accelerator: 'Ctrl+0' }),
        item('Zoom in', 'zoomIn', { accelerator: 'Ctrl+=' }),
        item('Zoom out', 'zoomOut', { accelerator: 'Ctrl+-' }),
        separator(),
        item('Full screen', 'fullscreen', { accelerator: 'F11' }),
      ],
    },
    {
      id: 'wsl',
      label: 'WSL',
      items: [
        item('Start', 'start', {
          enabled: idle && hasDistro && !running && !changing,
        }),
        item('Stop', 'stop', {
          enabled: idle && hasDistro && running,
        }),
        item('Open terminal window', 'open', {
          enabled: idle && hasDistro && !changing,
        }),
        item('Open files', 'folder', {
          enabled: idle && hasDistro && running,
        }),
        separator(),
        item('Set as default', 'default', {
          enabled: idle && hasDistro && !distro.isDefault && !changing,
        }),
        item('Hide from list', 'hide', {
          enabled: idle && hasDistro,
        }),
        item('Export…', 'export', {
          enabled: idle && hasDistro && !changing,
        }),
        item('Move…', 'move', {
          enabled: idle && hasDistro && !changing && !distro.isSystem,
        }),
        item('Settings for this environment…', 'settingsTarget', {
          enabled: idle,
        }),
        separator(),
        item('Shut down WSL', 'shutdown', { enabled: idle }),
        separator(),
        item('Unregister…', 'unregister', {
          enabled: idle && hasDistro && !changing,
        }),
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        item('Check for updates', 'checkUpdates'),
        separator(),
        item('About Harbor', 'about'),
      ],
    },
  ];
}

function nativeItem(entry) {
  if (entry.type === 'separator') {
    return { type: 'separator' };
  }
  const accelerators = {
    'Ctrl+N': 'CmdOrCtrl+N',
    'Ctrl+,': 'CmdOrCtrl+,',
    'Ctrl+Shift+C': 'CmdOrCtrl+Shift+C',
    'Ctrl+Shift+V': 'CmdOrCtrl+Shift+V',
    'Ctrl+Shift+A': 'CmdOrCtrl+Shift+A',
    'Ctrl+F': 'CmdOrCtrl+F',
    'Ctrl+0': 'CmdOrCtrl+0',
    'Ctrl+=': 'CmdOrCtrl+=',
    'Ctrl+-': 'CmdOrCtrl+-',
    F5: 'F5',
    F11: 'F11',
  };
  return {
    label: entry.label,
    enabled: entry.enabled !== false,
    accelerator: accelerators[entry.accelerator] || undefined,
    click: () => runCommand(entry.command),
  };
}

function applyMenu() {
  const template = menuModel().map((menu) => ({
    label: menu.label,
    submenu: menu.items.map(nativeItem),
  }));
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setMenuBarVisibility(false);
    mainWindow.webContents.send('harbor:menu-model', menuModel());
  }
}

function runCommand(command) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (command === 'quit') {
    app.quit();
    return;
  }
  if (command === 'about' || command === 'checkUpdates') {
    send(command);
    return;
  }
  if (command === 'resetZoom') {
    mainWindow.webContents.setZoomLevel(0);
    return;
  }
  if (command === 'zoomIn') {
    mainWindow.webContents.setZoomLevel(
      mainWindow.webContents.getZoomLevel() + 0.5,
    );
    return;
  }
  if (command === 'zoomOut') {
    mainWindow.webContents.setZoomLevel(
      mainWindow.webContents.getZoomLevel() - 0.5,
    );
    return;
  }
  if (command === 'fullscreen') {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return;
  }
  send(command);
}

function attachMenu(window) {
  mainWindow = window;
  window.setAutoHideMenuBar(true);
  window.setMenuBarVisibility(false);
  applyMenu();
}

function setMenuState(next = {}) {
  menuState = {
    ...menuState,
    ...next,
    distro: next.distro === undefined ? menuState.distro : next.distro,
  };
  applyMenu();
}

function getMenuModel() {
  return menuModel();
}

module.exports = {
  attachMenu,
  getMenuModel,
  runCommand,
  setMenuState,
};
