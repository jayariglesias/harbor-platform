const { app, Menu, Tray, nativeImage } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const ICON_PATH = path.join(__dirname, '../../src/assets/icon.ico');

let tray = null;
let mainWindow = null;
let quitting = false;
let presence = 'taskbar';

function currentPresence(value) {
  return value === 'tray' ? 'tray' : 'taskbar';
}

function showHarbor() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.setSkipTaskbar(presence === 'tray');
  mainWindow.show();
  mainWindow.focus();
}

function hideHarbor() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.hide();
}

function applyPresence(next) {
  presence = currentPresence(next);
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.setSkipTaskbar(presence === 'tray');
  if (presence === 'taskbar' && !mainWindow.isVisible()) {
    showHarbor();
  }
}

function trayMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Open Harbor',
      click: () => showHarbor(),
    },
    {
      label: 'Settings…',
      click: () => {
        showHarbor();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('harbor:menu', 'settings');
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Harbor',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
}

function ensureOverflowIcon(attempt = 0) {
  if (process.platform !== 'win32') {
    return;
  }

  const paths = new Set([process.execPath]);
  try {
    paths.add(fs.realpathSync(process.execPath));
  } catch {}
  const exeList = [...paths]
    .map((value) => `'${value.replace(/'/g, "''")}'`)
    .join(',');
  const script = `
$paths = @(${exeList})
$root = 'HKCU:\\Control Panel\\NotifyIconSettings'
if (-not (Test-Path $root)) { exit 0 }
Get-ChildItem $root | ForEach-Object {
  $item = Get-ItemProperty $_.PSPath
  $exe = [string]$item.ExecutablePath
  $real = $exe
  try { if ($exe) { $real = [System.IO.Path]::GetFullPath($exe) } } catch {}
  if ($exe -and ($paths -contains $exe -or $paths -contains $real)) {
    if ($null -eq $item.IsPromoted) {
      New-ItemProperty -Path $_.PSPath -Name IsPromoted -PropertyType DWord -Value 0 -Force | Out-Null
    }
    if (-not $item.InitialTooltip) {
      New-ItemProperty -Path $_.PSPath -Name InitialTooltip -PropertyType String -Value 'Harbor' -Force | Out-Null
    }
    'matched'
  }
}
`;

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true },
    (_error, stdout) => {
      if (String(stdout || '').includes('matched') || attempt >= 8) {
        return;
      }
      setTimeout(() => ensureOverflowIcon(attempt + 1), 400);
    },
  );
}

function attachTray(window, options = {}) {
  mainWindow = window;
  presence = currentPresence(options.presence);

  if (!tray) {
    const image = nativeImage.createFromPath(ICON_PATH);
    tray = new Tray(image.isEmpty() ? ICON_PATH : image);
    tray.setToolTip('Harbor');
    tray.setContextMenu(trayMenu());
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return;
      }
      if (
        presence === 'tray' &&
        mainWindow.isVisible() &&
        mainWindow.isFocused()
      ) {
        hideHarbor();
        return;
      }
      showHarbor();
    });
    ensureOverflowIcon();
  }

  window.on('close', (event) => {
    if (quitting || presence !== 'tray') {
      return;
    }
    event.preventDefault();
    hideHarbor();
  });

  window.on('minimize', () => {
    if (presence === 'tray') {
      hideHarbor();
    }
  });

  applyPresence(presence);
}

function markQuitting() {
  quitting = true;
}

module.exports = {
  applyPresence,
  attachTray,
  markQuitting,
  showHarbor,
};
