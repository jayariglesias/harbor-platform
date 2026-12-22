const { app } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { scriptsDir } = require('./paths');

const startedAt = Date.now();
const APP_ROOT = app.getAppPath();
const SCRIPT_ROOT = scriptsDir();

function decode(buffer) {
  const text = Buffer.isBuffer(buffer)
    ? buffer.toString('utf8')
    : String(buffer || '');
  return text.replace(/\u0000/g, '');
}

function readDiskVersion() {
  try {
    const raw = fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8');
    const version = JSON.parse(raw).version;
    return typeof version === 'string' && version.trim() ? version.trim() : '';
  } catch {
    return '';
  }
}

function walkNewest(root, newest) {
  if (!fs.existsSync(root)) {
    return newest;
  }
  const entries = fs.readdirSync(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') {
      continue;
    }
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      newest = walkNewest(full, newest);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const changed = fs.statSync(full).mtimeMs;
    if (changed > newest) {
      newest = changed;
    }
  }
  return newest;
}

function readWslVersion() {
  return new Promise((resolve) => {
    execFile(
      'wsl.exe',
      ['--version'],
      { windowsHide: true, timeout: 8000, encoding: 'buffer' },
      (error, stdout) => {
        if (error) {
          resolve('');
          return;
        }
        const text = decode(stdout);
        const match = text.match(/WSL version:\s*([^\r\n]+)/i);
        resolve(match ? match[1].trim() : '');
      },
    );
  });
}

async function getAboutInfo() {
  const version = app.getVersion();
  const diskVersion = readDiskVersion() || version;
  const newest = Math.max(walkNewest(APP_ROOT, 0), walkNewest(SCRIPT_ROOT, 0));
  const filesChanged = !app.isPackaged && newest > startedAt + 1000;
  const versionChanged = Boolean(diskVersion && diskVersion !== version);
  const wslVersion = await readWslVersion();

  return {
    name: 'Harbor',
    version,
    diskVersion,
    platform: `${process.platform} ${process.arch}`,
    wslVersion,
    filesChanged,
    versionChanged,
    updateReady: versionChanged || filesChanged,
  };
}

async function installUpdate() {
  const info = await getAboutInfo();
  if (!info.updateReady) {
    throw new Error('Harbor is already up to date.');
  }
  app.relaunch();
  app.quit();
  return { ok: true };
}

module.exports = {
  getAboutInfo,
  installUpdate,
};
