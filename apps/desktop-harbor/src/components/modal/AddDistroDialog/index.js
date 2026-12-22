import { escapeHtml } from '../../../lib/html.js';

function dialog() {
  return document.getElementById('addDistroDialog');
}

function field(id) {
  return document.getElementById(id);
}

function setMode(mode) {
  field('addDistroMode').value = mode;
  document.querySelectorAll('[data-add-mode]').forEach((block) => {
    block.hidden = block.dataset.addMode !== mode;
  });
  document.querySelector('[data-add-file]').hidden = mode === 'install';
  document.querySelector('[data-add-location]').hidden =
    mode === 'import-vhd-inplace';
}

function fileFilters(mode) {
  if (mode === 'import-tar') {
    return [{ name: 'Tar archives', extensions: ['tar', 'tar.gz', 'tar.xz'] }];
  }
  if (mode === 'install-file') {
    return [
      {
        name: 'WSL files',
        extensions: ['wsl', 'tar', 'tar.gz', 'tar.xz', 'vhdx'],
      },
    ];
  }
  return [{ name: 'WSL disks', extensions: ['vhdx', 'vhd'] }];
}

function validatePayload(payload, existingNames) {
  if (!payload.name) {
    return 'Enter a name for this distro.';
  }
  if (!/^[A-Za-z0-9._-]+$/.test(payload.name)) {
    return 'Use letters, numbers, dots, dashes, or underscores in the name.';
  }
  if (existingNames.includes(payload.name)) {
    return `${payload.name} is already installed.`;
  }
  if (payload.mode === 'install' && !payload.distro) {
    return 'Choose a distribution to install.';
  }
  if (payload.mode !== 'install' && !payload.file) {
    return 'Choose a file to import.';
  }
  if (
    payload.mode !== 'import-vhd-inplace' &&
    !/^[A-Za-z]:\\/.test(payload.location || '')
  ) {
    return 'Choose a Windows folder for this distro.';
  }
  return '';
}

async function fillOnlineDistros() {
  const select = field('addDistroCatalog');
  select.innerHTML = '<option value="">Loading distributions…</option>';
  try {
    const distros = await window.harborPlatform.distros.online();
    if (!distros.length) {
      select.innerHTML =
        '<option value="">No catalog distributions found</option>';
      return;
    }
    select.innerHTML = distros
      .map(
        (distro) =>
          `<option value="${escapeHtml(distro.id)}">${escapeHtml(distro.label)}</option>`,
      )
      .join('');
    const ubuntu =
      distros.find((distro) => distro.id === 'Ubuntu') ||
      distros.find((distro) => distro.id.startsWith('Ubuntu-'));
    if (ubuntu) {
      select.value = ubuntu.id;
    }
  } catch (error) {
    select.innerHTML = `<option value="">${escapeHtml(error.message)}</option>`;
  }
}

function defaultLocation(name) {
  return name ? `C:\\WSL\\${name}` : '';
}

function closeAddDistroDialog() {
  const root = dialog();
  if (root) {
    root.hidden = true;
  }
}

export async function openAddDistroDialog() {
  const root = dialog();
  if (!root) {
    return;
  }
  field('addDistroName').value = '';
  field('addDistroLocation').value = '';
  field('addDistroLocation').dataset.touched = '';
  field('addDistroFile').value = '';
  field('addDistroStart').checked = false;
  field('addDistroError').textContent = '';
  field('addDistroSubmit').disabled = false;
  field('addDistroSubmit').textContent = 'Add';
  setMode('install');
  root.hidden = false;
  field('addDistroName').focus();
  await fillOnlineDistros();
}

export function bindAddDistroDialog(onAdd, getExistingNames) {
  const root = dialog();
  if (!root || root.dataset.bound === 'true') {
    return;
  }
  root.dataset.bound = 'true';

  field('addDistroMode').addEventListener('change', (event) => {
    setMode(event.target.value);
    field('addDistroError').textContent = '';
  });
  field('addDistroName').addEventListener('input', (event) => {
    const location = field('addDistroLocation');
    if (!location.dataset.touched) {
      location.value = defaultLocation(event.target.value.trim());
    }
  });
  field('addDistroLocation').addEventListener('input', (event) => {
    event.target.dataset.touched = 'true';
  });
  field('addDistroBrowseLocation').addEventListener('click', async () => {
    const folder = await window.harborPlatform.dialog.folder();
    if (folder) {
      field('addDistroLocation').value = folder;
      field('addDistroLocation').dataset.touched = 'true';
    }
  });
  field('addDistroBrowseFile').addEventListener('click', async () => {
    const file = await window.harborPlatform.dialog.file(
      fileFilters(field('addDistroMode').value),
    );
    if (file) {
      field('addDistroFile').value = file;
    }
  });
  field('addDistroCancel').addEventListener('click', () => {
    closeAddDistroDialog();
  });
  field('addDistroCloseBtn').addEventListener('click', () => {
    closeAddDistroDialog();
  });
  root.addEventListener('click', (event) => {
    if (event.target === root) {
      closeAddDistroDialog();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root && !root.hidden) {
      closeAddDistroDialog();
    }
  });
  field('addDistroSubmit').addEventListener('click', async () => {
    const payload = {
      mode: field('addDistroMode').value,
      name: field('addDistroName').value.trim(),
      distro: field('addDistroCatalog').value,
      location: field('addDistroLocation').value.trim(),
      file: field('addDistroFile').value.trim(),
      startAfter: field('addDistroStart').checked,
    };
    const error = validatePayload(payload, getExistingNames?.() || []);
    field('addDistroError').textContent = error;
    if (error) {
      return;
    }
    field('addDistroSubmit').disabled = true;
    field('addDistroSubmit').textContent = 'Adding…';
    try {
      await onAdd(payload);
      closeAddDistroDialog();
    } catch (addError) {
      field('addDistroError').textContent = addError.message;
    } finally {
      field('addDistroSubmit').disabled = false;
      field('addDistroSubmit').textContent = 'Add';
    }
  });
}
