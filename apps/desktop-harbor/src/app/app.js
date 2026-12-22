import {
  flashButton,
  flashCopyResult,
  flashPasteResult,
} from '../components/common/ActionFlash/index.js';
import { BootSplash } from '../components/common/BootSplash/index.js';
import { setRefreshScanning } from '../components/common/ScanButton/index.js';
import {
  renderDistroInspector,
  renderPanelActions,
  renderWindowsInspector,
} from '../components/layout/Inspector/index.js';
import { renderSidebar } from '../components/layout/Sidebar/index.js';
import { bindTitleBar } from '../components/layout/TitleBar/index.js';
import {
  bindConfirmDialog,
  confirmDialog,
} from '../components/modal/ConfirmDialog/index.js';
import {
  bindSettingsDialog,
  openSettingsDialog,
  refreshSettingsDialog,
  syncSettingsChrome,
} from '../components/modal/SettingsDialog/index.js';
import {
  bindAddDistroDialog,
  openAddDistroDialog,
} from '../components/modal/AddDistroDialog/index.js';
import {
  bindAboutDialog,
  openAboutDialog,
} from '../components/modal/AboutDialog/index.js';
import { harborTerminal } from '../components/terminal/HarborTerminal/index.js';
import { distroLabel, visibleDistros } from '../core/display.js';
import { cleanError } from '../core/errors.js';
import {
  distroRunnable,
  persistSelected,
  selectedDistro,
  selectedTarget,
} from '../core/selection.js';
import { renderCache, state } from '../core/state.js';
import { escapeHtml } from '../lib/html.js';

const { hideBoot, setBootText, showBoot, showBootError } = BootSplash;

window.harborAllowSession = (id) => {
  if (id === 'windows') {
    return true;
  }
  const distro = (state.data?.distros || []).find((item) => item.name === id);
  return distroRunnable(distro);
};

function setBusy(busy) {
  state.busy = busy;
  document.body.classList.toggle('busy', busy);
  document.querySelectorAll('button, select').forEach((control) => {
    if (control.closest('.titlebar')) {
      return;
    }
    control.disabled = busy;
  });
  if (busy) {
    document
      .querySelectorAll('.modal button, .modal select, .modal input')
      .forEach((control) => {
        control.disabled = false;
      });
  }
  if (!busy) {
    renderCache.inspector = '';
    renderCache.panelActions = '';
    render();
    harborTerminal.setTerminalTools(
      document.getElementById('terminalEmpty').hidden,
    );
  }
  syncMenuState();
}

function syncMenuState() {
  const distro = selectedDistro();
  window.harborPlatform.menu.setState({
    busy: Boolean(state.busy),
    target: selectedTarget(),
    distro: distro
      ? {
          name: distro.name,
          state: distro.state,
          isDefault: Boolean(distro.isDefault),
          isSystem: Boolean(distro.isSystem),
        }
      : null,
    terminalReady: Boolean(document.getElementById('terminalEmpty')?.hidden),
  });
}

function modalOpen() {
  return [
    'settingsDialog',
    'addDistroDialog',
    'confirmDialog',
    'aboutDialog',
  ].some((id) => {
    const dialog = document.getElementById(id);
    return dialog && !dialog.hidden;
  });
}

function selectTarget(name) {
  state.selected = name;
  persistSelected();
  renderCache.inspector = '';
  renderCache.panelActions = '';
  render();
  showSelectedTerminal().catch((error) => {
    setError(error.message);
  });
}

function setError(message) {
  state.lastError = cleanError(message);
  document.getElementById('error').textContent = state.lastError;
}

function setLiveState(ok, text) {
  const live = document.getElementById('liveState');
  live.innerHTML = `<span class="dot ${ok ? 'on' : ''}"></span>${escapeHtml(text)}`;
}

async function syncShellSelect(target) {
  const settings = await window.harborPlatform.settings.get(target);
  state.settings = settings;
  const select = document.getElementById('shellSelect');
  const current = settings.activeShell;
  select.innerHTML = settings.choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.id)}" ${choice.id === current ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`,
    )
    .join('');
}

async function showSelectedTerminal() {
  try {
    const target = selectedTarget();
    document.getElementById('terminalTitle').textContent =
      target === 'windows' ? 'Windows terminal' : `${target} terminal`;
    await syncShellSelect(target);
    const distro = selectedDistro();

    if (distro?.isSystem) {
      document.getElementById('terminalMeta').textContent = 'System distro';
      harborTerminal.showEmpty(
        `${distro.name} is a system distro. Harbor keeps its shell closed.`,
        false,
      );
      return;
    }

    if (distro && distro.state !== 'Running') {
      const installing =
        distro.state === 'Installing' || distro.state === 'Uninstalling';
      document.getElementById('terminalMeta').textContent = distro.state;
      harborTerminal.showEmpty(
        installing
          ? `${distro.name} is ${distro.state.toLowerCase()}. Harbor will open a shell when WSL finishes.`
          : `${distro.name} is stopped. Start it to open a shell.`,
        !installing,
      );
      return;
    }

    try {
      await harborTerminal.showTerminal(target);
      if (state.lastError.includes('Start this distro')) {
        setError('');
      }
    } catch (error) {
      const latest = selectedDistro();
      if (latest && !distroRunnable(latest)) {
        document.getElementById('terminalMeta').textContent = latest.state;
        harborTerminal.showEmpty(
          `${latest.name} is stopped. Start it to open a shell.`,
          !latest.isSystem,
        );
        setError('');
        return;
      }
      document.getElementById('terminalMeta').textContent = 'Unavailable';
      harborTerminal.showEmpty(cleanError(error.message), Boolean(latest));
      setError(error.message);
    }
  } finally {
    syncMenuState();
  }
}

function syncPanelActions(target, distro) {
  const host = document.getElementById('panelActions');
  if (!host) {
    return;
  }
  const html = state.data ? renderPanelActions(target, distro) : '';
  if (html !== renderCache.panelActions) {
    host.innerHTML = html;
    renderCache.panelActions = html;
  }
}

function render() {
  const data = state.data;
  const target = selectedTarget();
  if (state.data) {
    state.selected = target;
    persistSelected();
  }
  const current = selectedDistro();
  const inspector = document.getElementById('inspector');
  const inspectorScroll =
    state.renderedTarget === target ? inspector.scrollTop : 0;
  state.renderedTarget = target;
  const active = document.activeElement;
  const keepTerminalFocus = Boolean(active?.closest?.('.terminal-pane'));

  renderSidebar();
  syncSettingsChrome();
  syncPanelActions(target, current);

  if (!data) {
    document.getElementById('title').textContent = 'Harbor';
    document.getElementById('subtitle').textContent =
      'Reading WSL environments…';
    inspector.innerHTML = '<p>Reading this machine…</p>';
    return;
  }

  if (target === 'windows' || !current) {
    document.getElementById('title').textContent = 'Windows';
    document.getElementById('subtitle').textContent = data.error
      ? 'WSL could not be read'
      : 'This machine';
    const html = renderWindowsInspector();
    if (html !== renderCache.inspector) {
      inspector.innerHTML = html;
      renderCache.inspector = html;
      inspector.scrollTop = inspectorScroll;
    }
  } else {
    document.getElementById('title').textContent = current.name;
    document.getElementById('subtitle').textContent =
      state.actionText || distroLabel(current);
    const html = renderDistroInspector(current);
    if (html !== renderCache.inspector) {
      inspector.innerHTML = html;
      renderCache.inspector = html;
      inspector.scrollTop = inspectorScroll;
    }
  }

  if (keepTerminalFocus) {
    harborTerminal.focusActive();
  }
  syncMenuState();
}

async function inspectNeeded(distros) {
  const pending = (distros || []).filter(
    (distro) => distro.needsInspect && !state.inspecting.has(distro.name),
  );
  await Promise.all(
    pending.map(async (distro) => {
      state.inspecting.add(distro.name);
      try {
        const inspected = await window.harborPlatform.inspect(distro.name);
        if (!state.data) {
          return;
        }
        state.data = {
          ...state.data,
          distros: state.data.distros.map((item) =>
            item.name === inspected.name ? { ...item, ...inspected } : item,
          ),
        };
        render();
      } catch (error) {
        setError(error.message);
      } finally {
        state.inspecting.delete(distro.name);
      }
    }),
  );
}

function mergeLiveIntoFull(full, started) {
  if (!state.data || (state.data.scannedAt || 0) <= started) {
    return full;
  }
  const liveByName = Object.fromEntries(
    (state.data.distros || []).map((distro) => [distro.name, distro]),
  );
  return {
    ...full,
    windowsPorts: state.data.windowsPorts || full.windowsPorts,
    distros: (full.distros || []).map((distro) => {
      const live = liveByName[distro.name];
      if (!live) {
        return distro;
      }
      return {
        ...distro,
        state: live.state,
        isDefault: live.isDefault,
        hostname: live.hostname || distro.hostname,
        uptime: live.uptime || distro.uptime,
        ports: live.state === 'Running' ? live.ports : [],
        facts:
          live.state === 'Running'
            ? {
                ...(distro.facts || {}),
                ...(live.hostname ? { HOST: live.hostname } : {}),
                ...(live.uptime ? { UPTIME: live.uptime } : {}),
                ...(live.facts?.PG_READY
                  ? { PG_READY: live.facts.PG_READY }
                  : {}),
                ...(live.facts?.PG_PORT ? { PG_PORT: live.facts.PG_PORT } : {}),
              }
            : {},
        tools:
          live.state === 'Running'
            ? {
                ...(distro.tools || {}),
                pgReady: live.tools?.pgReady || distro.tools?.pgReady,
                pgPort: live.tools?.pgPort || distro.tools?.pgPort,
              }
            : {},
      };
    }),
  };
}

async function loadStatus() {
  if (state.loading || state.busy) {
    return;
  }
  state.loading = true;
  const started = Date.now();
  setRefreshScanning(true);
  if (state.booting) {
    setBootText('Reading WSL environments…');
  }
  try {
    state.data = mergeLiveIntoFull(
      await window.harborPlatform.status(),
      started,
    );
    if (state.data.error) {
      setError(state.data.error);
    } else if (!state.lastError.startsWith('Live')) {
      setError('');
    }
    document.getElementById('refreshed').textContent =
      new Date().toLocaleTimeString();
    render();
    if (state.booting) {
      setBootText('Opening terminals…');
    }
    await harborTerminal.syncTerminals(
      (state.data.distros || []).map((distro) => distro.name),
    );
    await syncSelectedTerminal();
  } catch (error) {
    setError(error.message);
    throw error;
  } finally {
    state.loading = false;
    setRefreshScanning(false);
  }
}

async function syncSelectedTerminal() {
  const target = selectedTarget();
  const distro = selectedDistro();
  const emptyVisible = !document.getElementById('terminalEmpty').hidden;
  if (distro && !distroRunnable(distro)) {
    if (!emptyVisible) {
      await showSelectedTerminal();
    }
    return;
  }
  if (emptyVisible && (target === 'windows' || distroRunnable(distro))) {
    await showSelectedTerminal();
  }
}

async function loadLive(force) {
  if (!state.data) {
    return;
  }
  if (!force && (state.liveLoading || state.busy)) {
    return;
  }
  while (state.liveLoading) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!force && state.busy) {
    return;
  }
  state.liveLoading = true;
  const generation = state.liveGeneration;
  try {
    const live = await window.harborPlatform.live();
    if (generation !== state.liveGeneration) {
      return;
    }
    const previous = Object.fromEntries(
      (state.data.distros || []).map((distro) => [distro.name, distro]),
    );
    state.data = {
      ...state.data,
      ...live,
      distros: live.distros.map((distro) => {
        const before = previous[distro.name] || {};
        return {
          ...before,
          ...distro,
          tools:
            distro.state === 'Running'
              ? { ...(before.tools || {}), ...(distro.tools || {}) }
              : {},
        };
      }),
    };
    if (live.error) {
      setError(live.error);
      setLiveState(false, 'paused');
    } else {
      if (state.lastError.startsWith('Live')) {
        setError('');
      }
      setLiveState(true, 'live');
    }
    document.getElementById('refreshed').textContent =
      new Date().toLocaleTimeString();
    render();
    await harborTerminal.syncTerminals(
      live.distros.map((distro) => distro.name),
    );

    await syncSelectedTerminal();

    await inspectNeeded(state.data.distros);
    await pruneDistroSettings();
  } catch (error) {
    setError(`Live update failed: ${error.message}`);
    setLiveState(false, 'live paused · retrying');
  } finally {
    state.liveLoading = false;
  }
}

function actionLabel(action) {
  if (action === 'start') {
    return 'Starting…';
  }
  if (action === 'stop') {
    return 'Stopping…';
  }
  if (action === 'shutdown') {
    return 'Shutting down…';
  }
  if (action === 'default') {
    return 'Setting default…';
  }
  if (action === 'unregister') {
    return 'Unregistering…';
  }
  if (action === 'export') {
    return 'Exporting…';
  }
  if (action === 'move') {
    return 'Moving…';
  }
  return '';
}

function closesTerminal(action) {
  return (
    action === 'stop' ||
    action === 'shutdown' ||
    action === 'unregister' ||
    action === 'move'
  );
}

async function runAction(action, name) {
  const targetName = name || selectedDistro()?.name;
  setBusy(true);
  state.liveGeneration += 1;
  state.actionText = actionLabel(action);
  if (state.actionText) {
    document.getElementById('subtitle').textContent = state.actionText;
  }
  if (closesTerminal(action)) {
    harborTerminal.setIntentionalClose(true);
    if (action === 'stop' || action === 'shutdown') {
      document.getElementById('terminalMeta').textContent =
        action === 'shutdown' ? 'Shutting down…' : 'Stopping…';
    }
  }
  try {
    await window.harborPlatform.action(action, targetName);
    setError('');
    if (action === 'open' || action === 'folder') {
      return;
    }
    if (state.data && (action === 'start' || action === 'stop')) {
      const nextState = action === 'start' ? 'Running' : 'Stopped';
      state.data = {
        ...state.data,
        distros: state.data.distros.map((distro) =>
          distro.name === targetName
            ? {
                ...distro,
                state: nextState,
                inspected: action === 'start' ? distro.inspected : false,
                needsInspect: action === 'start',
                ports: action === 'start' ? distro.ports : [],
                tools: action === 'start' ? distro.tools : {},
                warnings:
                  action === 'start'
                    ? ['Reading git, Node, and ports…']
                    : ['Stopped. Start it to read git, Node, and ports.'],
              }
            : distro,
        ),
      };
      renderCache.inspector = '';
      renderCache.panelActions = '';
      render();
    }
    if (
      action === 'start' ||
      action === 'stop' ||
      action === 'shutdown' ||
      action === 'unregister'
    ) {
      state.actionText = '';
      await showSelectedTerminal();
    }
    await loadLive(true);
    if (action === 'unregister') {
      await loadStatus();
    }
    if (action === 'start') {
      inspectNeeded(state.data?.distros || []).catch((error) => {
        setError(error.message);
      });
    }
  } catch (error) {
    setError(error.message);
    if (closesTerminal(action)) {
      harborTerminal.setIntentionalClose(false);
      await showSelectedTerminal().catch(() => {});
    }
    throw error;
  } finally {
    harborTerminal.setIntentionalClose(false);
    state.actionText = '';
    setBusy(false);
  }
}

function refreshStatus() {
  loadStatus().catch((error) => {
    setError(error.message);
  });
}

function openDefaultDistro() {
  const distro = state.data?.distros?.find((item) => item.isDefault);
  if (!distro) {
    setError('No default WSL distro is set.');
    return;
  }
  runAction('open', distro.name).catch((error) => {
    setError(error.message);
  });
}

async function confirmShutdown() {
  const confirmed = await confirmDialog({
    title: 'Shut down WSL',
    message: 'Shut down all WSL distros?',
    confirmLabel: 'Shut down',
    tone: 'danger',
    focusCancel: true,
  });
  if (!confirmed) {
    return;
  }
  runAction('shutdown').catch((error) => {
    setError(error.message);
  });
}
document.getElementById('copyBtn').addEventListener('click', () => {
  harborTerminal
    .copySelection()
    .then((copied) => {
      flashCopyResult(copied);
    })
    .catch((error) => {
      setError(error.message);
    });
});
document.getElementById('pasteBtn').addEventListener('click', () => {
  harborTerminal
    .pasteClipboard()
    .then((pasted) => {
      flashPasteResult(pasted);
    })
    .catch((error) => {
      setError(error.message);
    });
});
document.getElementById('reconnectBtn').addEventListener('click', () => {
  const button = document.getElementById('reconnectBtn');
  const distro = selectedDistro();
  if (distro && !distroRunnable(distro)) {
    setError(
      distro.isSystem
        ? 'System distros stay closed here.'
        : 'Start this distro before reconnecting.',
    );
    return;
  }
  flashButton(button, 'Reconnecting…', 4000);
  harborTerminal
    .reconnectTerminal(selectedTarget())
    .then(() => {
      flashButton(button, 'Reconnected');
    })
    .catch((error) => {
      flashButton(button, 'Reconnect');
      setError(error.message);
    });
});
document.getElementById('terminalStartBtn').addEventListener('click', () => {
  const distro = selectedDistro();
  if (!distro) {
    return;
  }
  runAction('start', distro.name).catch((error) => {
    setError(error.message);
  });
});
document
  .getElementById('shellSelect')
  .addEventListener('change', async (event) => {
    const target = selectedTarget();
    const value = event.target.value;
    const next =
      target === 'windows'
        ? { windowsShell: value }
        : { distroSettings: { [target]: { shell: value } } };
    try {
      await window.harborPlatform.settings.set(next);
      const distro = selectedDistro();
      if (!distro || distroRunnable(distro) || target === 'windows') {
        await harborTerminal.reconnectTerminal(target);
      }
      await syncShellSelect(target);
    } catch (error) {
      setError(error.message);
    }
  });
document.body.addEventListener('click', (event) => {
  if (state.busy) {
    return;
  }
  const select = event.target.closest('[data-select]');
  if (select) {
    selectTarget(select.dataset.select);
    return;
  }
  if (event.target.closest('[data-add-distro]')) {
    openAddDistroDialog().catch((error) => {
      setError(error.message);
    });
    return;
  }
  const settingsTarget = event.target.closest('[data-open-settings]');
  if (settingsTarget) {
    openSettingsDialog(settingsTarget.dataset.openSettings || 'general');
    return;
  }
  const action = event.target.closest('[data-action]');
  if (!action || action.disabled) {
    return;
  }
  if (action.dataset.action === 'hide') {
    hideSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (action.dataset.action === 'export') {
    exportSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (action.dataset.action === 'move') {
    moveSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (action.dataset.action === 'unregister') {
    unregisterSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  runAction(action.dataset.action).catch((error) => {
    setError(error.message);
  });
});

function handleMenuCommand(command) {
  if (command === 'about' || command === 'checkUpdates') {
    if (
      ['settingsDialog', 'addDistroDialog', 'confirmDialog'].some((id) => {
        const open = document.getElementById(id);
        return open && !open.hidden;
      })
    ) {
      return;
    }
    openAboutDialog().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'find') {
    document.getElementById('distroFilter').focus();
    document.getElementById('distroFilter').select();
    return;
  }
  if (command === 'copy') {
    harborTerminal
      .copySelection()
      .then((copied) => {
        flashCopyResult(copied);
      })
      .catch((error) => {
        setError(error.message);
      });
    return;
  }
  if (command === 'paste') {
    harborTerminal
      .pasteClipboard()
      .then((pasted) => {
        flashPasteResult(pasted);
      })
      .catch((error) => {
        setError(error.message);
      });
    return;
  }
  if (command === 'selectAll') {
    harborTerminal.selectAll();
    return;
  }
  if (state.busy || modalOpen()) {
    return;
  }
  if (command === 'add') {
    openAddDistroDialog().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'openDefault') {
    openDefaultDistro();
    return;
  }
  if (command === 'settings') {
    openSettingsDialog('general');
    return;
  }
  if (command === 'settingsTarget') {
    openSettingsDialog(selectedTarget());
    return;
  }
  if (command === 'reconnect') {
    document.getElementById('reconnectBtn').click();
    return;
  }
  if (command === 'refresh') {
    refreshStatus();
    return;
  }
  if (command === 'selectWindows') {
    selectTarget('windows');
    return;
  }
  if (command === 'hide') {
    hideSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'export') {
    exportSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'move') {
    moveSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'unregister') {
    unregisterSelectedDistro().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (command === 'shutdown') {
    confirmShutdown().catch((error) => {
      setError(error.message);
    });
    return;
  }
  if (
    command === 'start' ||
    command === 'stop' ||
    command === 'open' ||
    command === 'folder' ||
    command === 'default'
  ) {
    runAction(command).catch((error) => {
      setError(error.message);
    });
  }
}

window.harborPlatform.menu.onCommand(handleMenuCommand);

window.harborPlatform.onResume(() => {
  loadStatus()
    .then(() => loadLive())
    .catch((error) => {
      setError(error.message);
    });
});

async function hideSelectedDistro() {
  const distro = selectedDistro();
  if (!distro) {
    return;
  }
  if (distro.isDefault) {
    const confirmed = await confirmDialog({
      title: 'Hide default distro',
      message: `${distro.name} is the default distro. Hide it from the list anyway? It stays installed.`,
      confirmLabel: 'Hide',
      focusCancel: true,
    });
    if (!confirmed) {
      return;
    }
  }
  const hidden = new Set(state.settings?.hiddenDistros || []);
  hidden.add(distro.name);
  await applyDisplaySettings({ hiddenDistros: [...hidden] });
}

async function unregisterSelectedDistro() {
  const distro = selectedDistro();
  if (!distro) {
    return;
  }
  const extra = distro.isSystem
    ? ' Docker or similar tools may recreate it.'
    : distro.isDefault
      ? ' It is the current default distro.'
      : '';
  const confirmed = await confirmDialog({
    title: 'Unregister distro',
    message: `Unregister ${distro.name}? This deletes its Linux filesystem.${extra}`,
    confirmLabel: 'Unregister',
    tone: 'danger',
    typed: {
      word: 'delete',
      name: distro.name,
    },
  });
  if (!confirmed) {
    return;
  }
  await runAction('unregister', distro.name);
}

async function exportSelectedDistro() {
  const distro = selectedDistro();
  if (!distro) {
    return;
  }
  const file = await window.harborPlatform.dialog.save({
    title: `Export ${distro.name}`,
    defaultPath: `${distro.name}.tar`,
    filters: [
      { name: 'Tar archive', extensions: ['tar'] },
      { name: 'Compressed tar', extensions: ['tar.gz', 'tar.xz'] },
      { name: 'VHDX', extensions: ['vhdx'] },
    ],
  });
  if (!file) {
    return;
  }
  setBusy(true);
  state.actionText = actionLabel('export');
  document.getElementById('subtitle').textContent = state.actionText;
  try {
    await window.harborPlatform.distros.export({ name: distro.name, file });
    setError('');
  } finally {
    state.actionText = '';
    setBusy(false);
  }
}

async function moveSelectedDistro() {
  const distro = selectedDistro();
  if (!distro) {
    return;
  }
  if (distro.isSystem) {
    setError('System distros stay where WSL installed them.');
    return;
  }
  const location = await window.harborPlatform.dialog.folder();
  if (!location) {
    return;
  }
  const confirmed = await confirmDialog({
    title: 'Move distro',
    message: `Move ${distro.name} to ${location}? Harbor will stop it first.`,
    confirmLabel: 'Move',
    focusCancel: true,
  });
  if (!confirmed) {
    return;
  }
  setBusy(true);
  state.liveGeneration += 1;
  state.actionText = actionLabel('move');
  document.getElementById('subtitle').textContent = state.actionText;
  harborTerminal.setIntentionalClose(true);
  document.getElementById('terminalMeta').textContent = 'Stopping…';
  try {
    await window.harborPlatform.distros.move({
      name: distro.name,
      location,
    });
    setError('');
    setBusy(false);
    await loadStatus();
    await showSelectedTerminal();
  } catch (error) {
    setBusy(false);
    throw error;
  } finally {
    harborTerminal.setIntentionalClose(false);
    state.actionText = '';
    if (state.busy) {
      setBusy(false);
    }
  }
}

async function addDistro(payload) {
  setBusy(true);
  state.actionText = 'Adding…';
  try {
    await window.harborPlatform.distros.add(payload);
    const hidden = (state.settings?.hiddenDistros || []).filter(
      (name) => name !== payload.name,
    );
    if (hidden.length !== (state.settings?.hiddenDistros || []).length) {
      await window.harborPlatform.settings.set({ hiddenDistros: hidden });
    }
    setError('');
    setBusy(false);
    await loadStatus();
    state.settings = {
      ...state.settings,
      ...(await window.harborPlatform.settings.get('windows')),
    };
    state.selected = payload.name;
    persistSelected();
    renderCache.sidebar = '';
    renderCache.inspector = '';
    renderCache.panelActions = '';
    render();
    if (payload.startAfter) {
      await runAction('start', payload.name);
      return;
    }
    await showSelectedTerminal();
  } catch (error) {
    setBusy(false);
    throw error;
  } finally {
    state.actionText = '';
    if (state.busy) {
      setBusy(false);
    }
  }
}

async function pruneDistroSettings() {
  if (!state.data || state.data.error || !state.settings) {
    return;
  }
  const names = new Set(
    (state.data.distros || []).map((distro) => distro.name),
  );
  const hidden = (state.settings.hiddenDistros || []).filter((name) =>
    names.has(name),
  );
  const labels = { ...(state.settings.distroLabels || {}) };
  let labelsChanged = false;
  for (const name of Object.keys(labels)) {
    if (!names.has(name)) {
      labels[name] = '';
      labelsChanged = true;
    }
  }
  const distroSettings = { ...(state.settings.distroSettings || {}) };
  let distroSettingsChanged = false;
  for (const name of Object.keys(distroSettings)) {
    if (!names.has(name)) {
      delete distroSettings[name];
      distroSettingsChanged = true;
    }
  }
  if (
    hidden.length === (state.settings.hiddenDistros || []).length &&
    !labelsChanged &&
    !distroSettingsChanged
  ) {
    return;
  }
  await applyDisplaySettings({
    hiddenDistros: hidden,
    distroLabels: labels,
    distroSettings,
    replaceDistroSettings: distroSettingsChanged,
  });
}

async function applyDisplaySettings(next) {
  const saved = await window.harborPlatform.settings.set(next);
  state.settings = {
    ...state.settings,
    ...saved,
  };
  renderCache.sidebar = '';
  renderCache.inspector = '';
  renderCache.panelActions = '';
  const previous = state.selected;
  render();
  refreshSettingsDialog();
  const target = selectedTarget();
  await syncShellSelect(target);
  if (target !== previous) {
    await showSelectedTerminal();
    return;
  }
  const shellChanged =
    Boolean(next.windowsShell) ||
    Boolean(next.distroShell) ||
    Boolean(
      next.distroSettings &&
      Object.values(next.distroSettings).some(
        (item) => item && Object.prototype.hasOwnProperty.call(item, 'shell'),
      ),
    );
  if (shellChanged) {
    const distro = selectedDistro();
    if (target === 'windows' || distroRunnable(distro)) {
      await harborTerminal.reconnectTerminal(target);
    }
  }
}

async function bootHarbor() {
  const started = Date.now();
  showBoot();
  setBootText('Opening Harbor…');
  render();
  const slowTimer = setTimeout(() => {
    if (state.booting) {
      setBootText('WSL is taking longer than usual…');
    }
  }, 8000);
  try {
    state.settings = await window.harborPlatform.settings.get('windows');
    await loadStatus();
    if (!state.data) {
      throw new Error('Harbor could not read this machine.');
    }
    await pruneDistroSettings();
    if (!state.selected) {
      state.selected = selectedTarget();
    }
    setBootText('Ready');
    render();
    await showSelectedTerminal();
    const wait = Math.max(0, 480 - (Date.now() - started));
    if (wait) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    await hideBoot();
  } catch (error) {
    setError(error.message);
    showBootError(cleanError(error.message));
  } finally {
    clearTimeout(slowTimer);
  }
}

document.getElementById('bootRetryBtn').addEventListener('click', () => {
  bootHarbor().catch((error) => {
    setError(error.message);
  });
});

bindTitleBar();
bindConfirmDialog();
bindAboutDialog();
bindSettingsDialog((next) =>
  applyDisplaySettings(next).catch((error) => {
    setError(error.message);
  }),
);
document.getElementById('distroFilter').addEventListener('input', (event) => {
  state.distroFilter = event.target.value;
  renderCache.sidebar = '';
  const matches = visibleDistros(state.data?.distros || []);
  const selectedIsDistro = Boolean(
    state.selected && state.selected !== 'windows',
  );
  if (
    selectedIsDistro &&
    matches.length &&
    !matches.some((distro) => distro.name === state.selected)
  ) {
    state.selected = matches[0].name;
    persistSelected();
    renderCache.inspector = '';
    renderCache.panelActions = '';
    render();
    showSelectedTerminal().catch((error) => {
      setError(error.message);
    });
    return;
  }
  render();
});
bindAddDistroDialog(addDistro, () =>
  (state.data?.distros || []).map((distro) => distro.name),
);
bootHarbor().catch((error) => {
  setError(error.message);
  showBootError(error.message);
});
setInterval(() => {
  loadLive().catch((error) => {
    setError(`Live update failed: ${error.message}`);
  });
}, 2000);
setInterval(() => {
  loadStatus().catch((error) => {
    setError(error.message);
  });
}, 20000);
