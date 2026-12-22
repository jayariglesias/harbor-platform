let latest = null;
let checking = false;

function dialog() {
  return document.getElementById('aboutDialog');
}

function setText(id, value) {
  const node = document.getElementById(id);
  if (node) {
    node.textContent = value;
  }
}

function statusText(info) {
  if (info.versionChanged) {
    return `Version ${info.diskVersion} is ready. This window is running ${info.version}.`;
  }
  if (info.filesChanged) {
    return 'Harbor files changed since this window opened. Restart to load them.';
  }
  return 'Harbor is up to date.';
}

function detailsText(info) {
  return [
    `Harbor ${info.version}`,
    info.diskVersion && info.diskVersion !== info.version
      ? `Files ${info.diskVersion}`
      : '',
    info.wslVersion ? `WSL ${info.wslVersion}` : '',
    info.platform || '',
  ]
    .filter(Boolean)
    .join('\n');
}

function renderAbout(info) {
  latest = info;
  setText('aboutVersion', `Version ${info.version}`);
  setText('aboutUpdateStatus', statusText(info));
  setText('aboutWsl', info.wslVersion || '-');
  setText('aboutPlatform', info.platform || '-');
  const updateBtn = document.getElementById('aboutUpdateBtn');
  if (updateBtn) {
    updateBtn.hidden = !info.updateReady;
    updateBtn.disabled = checking;
  }
}

async function refreshAbout() {
  if (checking) {
    return latest;
  }
  checking = true;
  setText('aboutUpdateStatus', 'Checking for updates…');
  const checkBtn = document.getElementById('aboutCheckBtn');
  const updateBtn = document.getElementById('aboutUpdateBtn');
  if (checkBtn) {
    checkBtn.disabled = true;
  }
  if (updateBtn) {
    updateBtn.disabled = true;
  }
  try {
    const info = await window.harborPlatform.about.info();
    renderAbout(info);
    return info;
  } catch (error) {
    setText(
      'aboutUpdateStatus',
      error.message || 'Harbor could not check for updates.',
    );
    throw error;
  } finally {
    checking = false;
    if (checkBtn) {
      checkBtn.disabled = false;
    }
    if (updateBtn) {
      updateBtn.disabled = false;
    }
  }
}

function closeAboutDialog() {
  const root = dialog();
  if (root) {
    root.hidden = true;
  }
}

function aboutDialogOpen() {
  const root = dialog();
  return Boolean(root && !root.hidden);
}

export async function openAboutDialog() {
  const root = dialog();
  if (!root) {
    return;
  }
  root.hidden = false;
  document.getElementById('aboutCloseBtn')?.focus();
  await refreshAbout();
}

export function bindAboutDialog() {
  const root = dialog();
  if (!root || root.dataset.bound === 'true') {
    return;
  }
  root.dataset.bound = 'true';

  document.getElementById('aboutCloseBtn').addEventListener('click', () => {
    closeAboutDialog();
  });
  document.getElementById('aboutDoneBtn').addEventListener('click', () => {
    closeAboutDialog();
  });
  document.getElementById('aboutCheckBtn').addEventListener('click', () => {
    refreshAbout().catch(() => {});
  });
  document.getElementById('aboutUpdateBtn').addEventListener('click', () => {
    window.harborPlatform.about.update().catch((error) => {
      setText(
        'aboutUpdateStatus',
        error.message || 'Harbor could not restart to update.',
      );
    });
  });
  document
    .getElementById('aboutCopyBtn')
    .addEventListener('click', async () => {
      if (!latest) {
        return;
      }
      await window.harborPlatform.clipboard.write(detailsText(latest));
      const button = document.getElementById('aboutCopyBtn');
      const original = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => {
        button.textContent = original;
      }, 1400);
    });
  root.addEventListener('click', (event) => {
    if (event.target === root) {
      closeAboutDialog();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && aboutDialogOpen()) {
      closeAboutDialog();
    }
  });
}
