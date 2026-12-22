const { BrowserWindow } = require('electron');
const pty = require('node-pty');
const { readSettings, resolveShell, shellPreference } = require('./settings');

const sessions = new Map();

function assertTarget(target) {
  if (target === 'windows') {
    return;
  }
  if (!/^[A-Za-z0-9._-]+$/.test(target || '')) {
    throw new Error('Unknown terminal');
  }
}

function broadcast(channel, payload) {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, payload);
  }
}

function closeSession(id) {
  if (id !== 'windows' && !/^[A-Za-z0-9._-]+$/.test(id || '')) {
    return;
  }
  const session = sessions.get(id);
  if (!session) {
    return;
  }
  try {
    session.pty.kill();
  } catch {}
  sessions.delete(id);
}

function closeDistroSessions() {
  for (const id of [...sessions.keys()]) {
    if (id !== 'windows') {
      closeSession(id);
    }
  }
}

function closeMissingSessions(liveIds) {
  const keep = new Set(['windows', ...(liveIds || [])]);
  for (const id of [...sessions.keys()]) {
    if (!keep.has(id)) {
      closeSession(id);
    }
  }
}

function clampSize(value, fallback) {
  const size = Number(value);
  return Number.isFinite(size) && size > 0 && size < 1000
    ? Math.floor(size)
    : fallback;
}

function openSession(target, cols, rows) {
  assertTarget(target);
  const nextCols = clampSize(cols, 80);
  const nextRows = clampSize(rows, 24);
  const existing = sessions.get(target);
  if (existing) {
    existing.pty.resize(nextCols, nextRows);
    return { id: target, label: existing.label, reused: true };
  }

  const settings = readSettings();
  const preference = shellPreference(target, settings);
  const shell = resolveShell(target, preference);

  let ptyProcess;
  try {
    ptyProcess = pty.spawn(shell.file, shell.args, {
      name: 'xterm-256color',
      cols: nextCols,
      rows: nextRows,
      cwd:
        shell.file === 'wsl.exe'
          ? undefined
          : process.env.USERPROFILE || process.cwd(),
      env: process.env,
    });
  } catch (error) {
    throw new Error(error.message || 'Could not start the terminal.');
  }

  ptyProcess.onData((data) => {
    broadcast('terminal:data', { id: target, data });
  });
  ptyProcess.onExit(() => {
    sessions.delete(target);
    broadcast('terminal:exit', { id: target });
  });

  sessions.set(target, { pty: ptyProcess, label: shell.label });
  return { id: target, label: shell.label, reused: false };
}

function writeSession(id, data) {
  assertTarget(id);
  const session = sessions.get(id);
  if (!session) {
    return { ok: false, ended: true };
  }
  session.pty.write(data);
  return { ok: true };
}

function resizeSession(id, cols, rows) {
  if (id !== 'windows' && !/^[A-Za-z0-9._-]+$/.test(id || '')) {
    return;
  }
  const session = sessions.get(id);
  if (session) {
    session.pty.resize(
      clampSize(cols, session.pty.cols),
      clampSize(rows, session.pty.rows),
    );
  }
}

function closeAllSessions() {
  for (const id of [...sessions.keys()]) {
    closeSession(id);
  }
}

module.exports = {
  closeAllSessions,
  closeDistroSessions,
  closeMissingSessions,
  closeSession,
  openSession,
  resizeSession,
  writeSession,
};
