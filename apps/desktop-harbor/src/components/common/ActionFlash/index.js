const timers = new Map();

export function flashButton(button, text, restoreMs = 1400) {
  if (!button) {
    return;
  }
  const original = button.dataset.label || button.textContent;
  button.dataset.label = original;
  button.textContent = text;
  button.classList.add('flash');
  clearTimeout(timers.get(button));
  timers.set(
    button,
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove('flash');
      timers.delete(button);
    }, restoreMs),
  );
}

export function flashCopyResult(copied) {
  flashButton(
    document.getElementById('copyBtn'),
    copied ? 'Copied' : 'Select text',
  );
}

export function flashPasteResult(pasted) {
  flashButton(
    document.getElementById('pasteBtn'),
    pasted ? 'Pasted' : 'Nothing to paste',
    pasted ? 1400 : 1600,
  );
}
