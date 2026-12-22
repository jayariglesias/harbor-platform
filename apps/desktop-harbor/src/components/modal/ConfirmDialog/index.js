let pending = null;
let typedConfirm = null;

function dialog() {
  return document.getElementById('confirmDialog');
}

function typedReady() {
  if (!typedConfirm) {
    return true;
  }
  const word = document.getElementById('confirmTypedWord')?.value.trim();
  const name = document.getElementById('confirmTypedName')?.value.trim();
  return word === typedConfirm.word && name === typedConfirm.name;
}

function syncConfirmOk() {
  const ok = document.getElementById('confirmOk');
  if (ok) {
    ok.disabled = !typedReady();
  }
}

function finish(result) {
  if (result && !typedReady()) {
    return;
  }
  const root = dialog();
  if (root) {
    root.hidden = true;
  }
  typedConfirm = null;
  const resolve = pending;
  pending = null;
  if (resolve) {
    resolve(result);
  }
}

export function bindConfirmDialog() {
  const root = dialog();
  if (!root || root.dataset.bound === 'true') {
    return;
  }
  root.dataset.bound = 'true';
  document.getElementById('confirmCancel').addEventListener('click', () => {
    finish(false);
  });
  document.getElementById('confirmCloseBtn').addEventListener('click', () => {
    finish(false);
  });
  document.getElementById('confirmOk').addEventListener('click', () => {
    finish(true);
  });
  document
    .getElementById('confirmTypedWord')
    .addEventListener('input', syncConfirmOk);
  document
    .getElementById('confirmTypedName')
    .addEventListener('input', syncConfirmOk);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && pending && typedConfirm) {
      event.preventDefault();
      finish(true);
    }
  });
  root.addEventListener('click', (event) => {
    if (event.target === root) {
      finish(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pending) {
      finish(false);
    }
  });
}

export function confirmDialog({
  title = 'Confirm',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  focusCancel = false,
  typed = null,
} = {}) {
  bindConfirmDialog();
  const root = dialog();
  if (!root) {
    return Promise.resolve(false);
  }
  if (pending) {
    finish(false);
  }
  const ok = document.getElementById('confirmOk');
  const cancel = document.getElementById('confirmCancel');
  const typedBox = document.getElementById('confirmTyped');
  const wordInput = document.getElementById('confirmTypedWord');
  const nameInput = document.getElementById('confirmTypedName');
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message || '';
  ok.textContent = confirmLabel;
  cancel.textContent = cancelLabel;
  ok.classList.toggle('danger', tone === 'danger');
  ok.classList.toggle('primary', tone !== 'danger');
  typedConfirm = typed
    ? {
        word: String(typed.word || 'delete'),
        name: String(typed.name || ''),
      }
    : null;
  typedBox.hidden = !typedConfirm;
  wordInput.value = '';
  nameInput.value = '';
  document.getElementById('confirmTypedNameLabel').textContent =
    typedConfirm?.name || 'distro name';
  syncConfirmOk();
  root.hidden = false;
  if (typedConfirm) {
    wordInput.focus();
  } else {
    (focusCancel ? cancel : ok).focus();
  }
  return new Promise((resolve) => {
    pending = resolve;
  });
}
