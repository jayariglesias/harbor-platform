<p align="center">
  <img src="apps/desktop-harbor/src/assets/logo.png" alt="Harbor" width="96" height="96" />
</p>

<h1 align="center">Harbor</h1>

<p align="center">
  A local desktop control plane for WSL environments on Windows.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.0-6ea8ff" />
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-121822" />
  <img alt="WSL" src="https://img.shields.io/badge/WSL-2-3dd68c" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f" />
</p>

Harbor sits beside your distros and keeps the everyday work in one window: start and stop environments, open a shell, watch ports, and check the tools each distro actually has. It runs on your machine. Nothing is sent to a Harbor server.

## Features

- **Live overview.** Distro state refreshes every 2 seconds. A full scan rereads tools, Git identity, and ports every 20 seconds.
- **Built-in terminals.** Each running distro, and Windows, gets a shell in the main window. Copy and paste use `Ctrl+Shift+C` and `Ctrl+Shift+V`.
- **Distro actions.** Start, stop, open, browse files, set the default, hide, export, move, and unregister. Unregister asks you to type `delete` and the distro name.
- **Add environments.** Install from the WSL catalog, install from a local file, or import a tar archive or VHDX.
- **Windows panel.** See the machine hostname, Git identity, Node, npm, and listening ports.
- **Per-environment settings.** General settings cover the app. Each distro can keep its own shell and display choices.
- **Tray and taskbar.** Keep Harbor on the taskbar, or leave it in the system tray only.
- **About and updates.** Help shows the Harbor version and offers Update when the files on disk are newer than the running window.

## Requirements

- Windows 10 or Windows 11
- WSL 2
- Node.js 20 to 25
- pnpm 10

Harbor talks to the WSL already installed on the machine. It does not replace `wsl.exe`.

## Quick start

```powershell
git clone https://github.com/jayariglesias/harbor-platform.git
cd harbor-platform
pnpm install
pnpm start
```

Or launch the desktop process directly:

```powershell
powershell -File .\scripts\start.ps1
```

`pnpm start` and `scripts\start.ps1` both open the Electron app in `apps/desktop-harbor`.

## Using Harbor

The left list shows Windows and every visible distro. New distros appear automatically. The center pane is the terminal for the selected environment. The right pane shows the facts Harbor collected for that environment.

| Action | What it does |
| --- | --- |
| Start / Stop | Starts a stopped distro, or shuts a running one down |
| Open | Opens the distro in Windows Terminal, or in a WSL window if Terminal is unavailable |
| Files | Opens the running distro in File Explorer |
| Set default | Makes that distro the WSL default |
| Hide | Removes the distro from the Harbor list and leaves it installed |
| Export | Saves the distro as tar, tar.gz, tar.xz, or VHDX |
| Move | Relocates the distro disk to another empty Windows folder |
| Unregister | Deletes the distro filesystem after typed confirmation |

Git identity in a distro panel is that distro’s global Git config. The Windows panel shows the Windows Git config. Those are separate.

## Settings

Open **File → Settings**, or press `Ctrl+,`.

Settings are stored as JSON at:

```text
%APPDATA%\Harbor\settings.json
```

Harbor writes that file atomically. There is no database.

General settings cover:

- Where Harbor appears: taskbar and tray, or tray only
- Which distros stay in the sidebar
- The default shell for distros
- The default facts shown on a distro panel

A distro can opt out of the general display and keep its own field list. Settings opened from a panel show that panel only.

## Add a display field

Harbor’s right panel is driven by a catalog, so a new fact does not need a custom screen.

1. Collect a `KEY=value` line in `scripts/inspect.sh`, or in `scripts/facts.sh` for extra fields.
2. Add the field in `apps/desktop-harbor/src/core/display.js`:

```js
{ id: 'toolchain.python', label: 'Python', fact: 'PYTHON_VERSION', mono: true }
```

Settings and the panel pick the field up automatically. New fields start visible.

Use `when: 'running'` when the value only makes sense while the distro is up. Use `from` when the value already lives on the distro or Windows object.

## Project layout

```text
harbor-platform/
  apps/desktop-harbor/     Electron app
    electron/main/         Window, WSL, settings, tray, terminal
    electron/preload/      Safe bridge to the UI
    src/app/               Shell, styles, boot
    src/components/        Layout, dialogs, terminal
    src/core/              Display catalog and selection
    src/assets/            Logo and Windows icon
    src/vendor/            Terminal renderer files
  scripts/                 Inspect and live WSL collectors
  scripts/start.ps1        Local launcher
```

## Security

Harbor is a local app, and it is built to stay local.

- The renderer runs sandboxed, with context isolation and no Node integration.
- The window loads Harbor’s own files only. Extra windows and in-app navigation are blocked.
- Privileged actions are accepted only from the Harbor window.
- Distro names, install paths, and menu commands are checked before WSL or the shell is called.
- External links open only when they are plain `http` or `https` URLs.
- Unregister requires typing `delete` and the distro name.

A distro can still run whatever you type in its terminal. Harbor does not sandbox Linux itself.

## Windows installer

Harbor ships a Windows installer only. Linux and Mac builds are omitted because Harbor depends on WSL and Windows.

```powershell
pnpm install
pnpm dist
```

That writes `Harbor Setup 1.0.0.exe` under `dist/`. The installer adds Start menu and desktop shortcuts. The machine still needs WSL 2. The installer packages Harbor. It does not install Ubuntu or your distros.

## Updates

When Harbor runs from this source tree, **Help → About Harbor** shows the running version. **Check for updates** compares that version with `apps/desktop-harbor/package.json`. If the files on disk are newer, **Update** restarts Harbor.

## Development

```powershell
pnpm install
pnpm start
pnpm dist
pnpm format
```

Useful places to edit:

| Path | Role |
| --- | --- |
| `apps/desktop-harbor/electron/main/wsl.js` | Distro list, inspect, start, stop, export, move |
| `apps/desktop-harbor/src/core/display.js` | Fields shown on each panel |
| `scripts/inspect.sh` | Facts collected from a running distro |
| `apps/desktop-harbor/src/app/globals.css` | Window styling |

## License

This repository does not include a license file yet. Add one before publishing Harbor for reuse.
