import {
  flashCopyResult,
  flashPasteResult,
} from '../../common/ActionFlash/index.js';

const terminals = new Map();
const dead = new Set();
let activeId = '';
let intentionalClose = false;

function host() {
  return document.getElementById('terminalHost');
}

function setTerminalState(text) {
  const meta = document.getElementById('terminalMeta');
  if (meta) {
    meta.textContent = text;
  }
}

function setTerminalTools(enabled) {
  ['copyBtn', 'pasteBtn', 'reconnectBtn', 'shellSelect'].forEach((id) => {
    const control = document.getElementById(id);
    if (control) {
      control.disabled = !enabled;
    }
  });
  const actions = document.querySelector('.terminal-actions');
  if (actions) {
    actions.hidden = !enabled;
  }
}

function sessionAllowed(id) {
  if (typeof window.harborAllowSession === 'function') {
    return window.harborAllowSession(id);
  }
  return true;
}

function activeView() {
  return terminals.get(activeId) || null;
}

async function copySelection(showFeedback = false) {
  const view = activeView();
  if (!view || !view.term.hasSelection()) {
    if (showFeedback) {
      flashCopyResult(false);
    }
    return false;
  }
  await window.harborPlatform.clipboard.write(view.term.getSelection());
  view.term.focus();
  if (showFeedback) {
    flashCopyResult(true);
  }
  return true;
}

async function pasteClipboard(showFeedback = false) {
  const view = activeView();
  if (!view) {
    if (showFeedback) {
      flashPasteResult(false);
    }
    return false;
  }
  const text = await window.harborPlatform.clipboard.read();
  if (text) {
    view.term.paste(text);
  }
  view.term.focus();
  if (showFeedback) {
    flashPasteResult(Boolean(text));
  }
  return Boolean(text);
}

function selectAll() {
  const view = activeView();
  if (!view || view.pane.hidden) {
    return false;
  }
  view.term.selectAll();
  view.term.focus();
  return true;
}

function focusActive() {
  const view = activeView();
  if (!view || view.pane.hidden || view.term.hasSelection()) {
    return;
  }
  view.term.focus();
}

function trimUrl(url) {
  return String(url || '').replace(/[),.;]+$/g, '');
}

function wrappedBlock(term, lineNumber) {
  const buffer = term.buffer.active;
  let start = lineNumber;
  while (start > 1 && buffer.getLine(start - 1)?.isWrapped) {
    start -= 1;
  }
  let end = lineNumber;
  while (buffer.getLine(end)?.isWrapped) {
    end += 1;
  }
  let text = '';
  const spans = [];
  for (let y = start; y <= end; y += 1) {
    const line = buffer.getLine(y - 1);
    const value = line ? line.translateToString(false) : '';
    spans.push({ y, start: text.length, text: value });
    text += value;
  }
  return { text, spans };
}

function rangeForSlice(spans, start, end) {
  const first = spans.find(
    (span) => start >= span.start && start < span.start + span.text.length,
  );
  const last = [...spans]
    .reverse()
    .find((span) => end > span.start && end <= span.start + span.text.length);
  if (!first || !last) {
    return null;
  }
  return {
    start: { x: start - first.start + 1, y: first.y },
    end: { x: end - last.start + 1, y: last.y },
  };
}

function bindLinks(term) {
  term.registerLinkProvider({
    provideLinks(lineNumber, callback) {
      const block = wrappedBlock(term, lineNumber);
      const links = [];
      const pattern = /https?:\/\/[^\s]+/g;
      let match = pattern.exec(block.text);
      while (match) {
        const url = trimUrl(match[0]);
        const range = rangeForSlice(
          block.spans,
          match.index,
          match.index + url.length,
        );
        if (range && range.start.y <= lineNumber && range.end.y >= lineNumber) {
          links.push({
            range,
            text: url,
            activate() {
              window.harborPlatform.openExternal(url).catch(() => {});
            },
          });
        }
        match = pattern.exec(block.text);
      }
      callback(links);
    },
  });
}

function bindClipboard(term) {
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== 'keydown') {
      return true;
    }
    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && key === 'c' && (term.hasSelection() || event.shiftKey)) {
      if (term.hasSelection()) {
        copySelection(true).catch(() => {});
      }
      return false;
    }
    if (modifier && key === 'v') {
      pasteClipboard(true).catch(() => {});
      return false;
    }
    return true;
  });
}

function createView(id) {
  const pane = document.createElement('div');
  pane.className = 'terminal-view';
  pane.dataset.terminal = id;
  host().appendChild(pane);

  const term = new Terminal({
    cursorBlink: true,
    scrollback: 4000,
    fontFamily: 'Consolas, "Cascadia Mono", monospace',
    fontSize: 12,
    theme: {
      background: '#0b1017',
      foreground: '#e8edf5',
      cursor: '#6ea8ff',
    },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(pane);
  bindClipboard(term);
  bindLinks(term);
  pane.addEventListener('mousedown', () => {
    term.focus();
  });
  pane.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (term.hasSelection()) {
      copySelection(true).catch(() => {});
      return;
    }
    pasteClipboard(true).catch(() => {});
  });
  term.onData((data) => {
    if (!sessionAllowed(id)) {
      return;
    }
    if (dead.has(id)) {
      if (intentionalClose || !sessionAllowed(id)) {
        return;
      }
      harborTerminal.reconnectTerminal(id).catch(() => {});
      return;
    }
    window.harborPlatform.terminal.write(id, data).then((result) => {
      if (result && result.ended && sessionAllowed(id)) {
        dead.add(id);
        harborTerminal.reconnectTerminal(id).catch(() => {});
      }
    });
  });

  const view = { pane, term, fit };
  terminals.set(id, view);
  return view;
}

function fitView(view) {
  if (!view || view.pane.hidden) {
    return { cols: 80, rows: 24 };
  }
  view.fit.fit();
  return { cols: view.term.cols, rows: view.term.rows };
}

function showEmpty(message, canStart) {
  const empty = document.getElementById('terminalEmpty');
  const text = document.getElementById('terminalEmptyText');
  const start = document.getElementById('terminalStartBtn');
  empty.hidden = false;
  text.textContent = message;
  start.hidden = !canStart;
  host().hidden = true;
  setTerminalTools(false);
}

function hideEmpty() {
  document.getElementById('terminalEmpty').hidden = true;
  host().hidden = false;
  setTerminalTools(true);
}

async function showTerminal(id) {
  if (!sessionAllowed(id)) {
    throw new Error('Start this distro before opening a terminal.');
  }
  activeId = id;
  hideEmpty();
  for (const [key, view] of terminals) {
    view.pane.hidden = key !== id;
  }
  const view = terminals.get(id) || createView(id);
  view.pane.hidden = false;
  const size = fitView(view);
  setTerminalState('Connecting…');
  const session = await Promise.race([
    window.harborPlatform.terminal.open(id, size.cols, size.rows),
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error('Terminal took too long to start.')),
        15000,
      );
    }),
  ]);
  if (!session.reused) {
    view.term.reset();
  }
  dead.delete(id);
  setTerminalState(session.label);
  view.term.focus();
  return session;
}

async function reconnectTerminal(id) {
  if (!sessionAllowed(id)) {
    throw new Error('Start this distro before opening a terminal.');
  }
  const view = terminals.get(id);
  if (view) {
    view.term.reset();
  }
  dead.delete(id);
  await window.harborPlatform.terminal.close(id);
  if (activeId === id) {
    return showTerminal(id);
  }
  return null;
}

function disposeTerminal(id) {
  const view = terminals.get(id);
  if (!view) {
    return;
  }
  view.term.dispose();
  view.pane.remove();
  terminals.delete(id);
  dead.delete(id);
}

async function syncTerminals(liveIds) {
  const keep = new Set(['windows', ...(liveIds || [])]);
  for (const id of [...terminals.keys()]) {
    if (!keep.has(id)) {
      disposeTerminal(id);
    }
  }
  await window.harborPlatform.terminal.closeMissing([...keep]);
}

window.harborPlatform.terminal.onData(({ id, data }) => {
  const view = terminals.get(id);
  if (view) {
    view.term.write(data);
  }
});

window.harborPlatform.terminal.onExit(({ id }) => {
  dead.add(id);
  if (intentionalClose) {
    return;
  }
  const view = terminals.get(id);
  if (view) {
    view.term.writeln('\r\n[session ended · press Enter or Reconnect]');
  }
  if (activeId === id) {
    setTerminalState('Session ended');
  }
});

function setIntentionalClose(value) {
  intentionalClose = Boolean(value);
}

function refitActive() {
  const view = terminals.get(activeId);
  if (!view || view.term.hasSelection()) {
    return;
  }
  const size = fitView(view);
  window.harborPlatform.terminal.resize(activeId, size.cols, size.rows);
}

window.addEventListener('resize', refitActive);
new ResizeObserver(refitActive).observe(host());

export const harborTerminal = {
  copySelection,
  focusActive,
  pasteClipboard,
  reconnectTerminal,
  selectAll,
  setIntentionalClose,
  setTerminalTools,
  showEmpty,
  showTerminal,
  syncTerminals,
};
