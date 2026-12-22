import { Stat } from '../../common/Stat/index.js';
import {
  DISTRO_SECTIONS,
  WINDOWS_SECTIONS,
  distroLabel,
  fieldValue,
  fieldVisible,
  sectionVisible,
} from '../../../core/display.js';
import { distroRunnable } from '../../../core/selection.js';
import { state } from '../../../core/state.js';
import { escapeHtml, portRows, row } from '../../../lib/html.js';

const ICONS = {
  start: 'M5 3.2v9.6L13.2 8 5 3.2Z',
  stop: 'M4.2 4.2h7.6v7.6H4.2z',
  open: 'M3 3.5h6.2v1.4H4.4v6.7h6.7V8.3H12.5V13H3V3.5Zm6.8 0H13v3.2h-1.4V5.9L8.2 9.3 7.2 8.3l3.4-3.4H9.8V3.5Z',
  folder: 'M2.4 4.2h4.1l1.1 1.3H13.6v7.1H2.4V4.2Zm1.3 2.6v4.5h8.6V6.8H3.7Z',
  default:
    'M8 2.2 9.5 6h3.9l-3.1 2.4 1.2 3.8L8 10.2 4.5 12.2l1.2-3.8L2.6 6h3.9L8 2.2Z',
  hide: 'M2.2 8s2.2-3.6 5.8-3.6S13.8 8 13.8 8s-2.2 3.6-5.8 3.6S2.2 8 2.2 8Zm5.8 2.1A2.1 2.1 0 1 0 8 5.9a2.1 2.1 0 0 0 0 4.2Z',
  export:
    'M7.3 2.4h1.4v6.1l1.8-1.8 1 1-3.5 3.5-3.5-3.5 1-1 1.8 1.8V2.4ZM3 12.2h10v1.4H3v-1.4Z',
  move: 'M3 7.3h6.1L7.3 5.5l1-1L12 8.2 8.3 11.9l-1-1 1.8-1.8H3V7.3Zm7.2-4.1H13v9.6h-2.8v-1.4h1.4V4.6h-1.4V3.2Z',
  unregister:
    'M5.2 3.2h5.6v1.3H13v1.4H3V4.5h2.2V3.2Zm-.6 3.4h6.8l-.5 6.2H5.1L4.6 6.6Z',
  settings:
    'M6.7 1.2h2.6l.28 1.42c.36.1.7.26 1 .46l1.34-.48 1.84 1.84-.48 1.34c.2.3.36.64.46 1L15 6.7v2.6l-1.42.28c-.1.36-.26.7-.46 1l.48 1.34-1.84 1.84-1.34-.48c-.3.2-.64.36-1 .46L9.3 14.8H6.7l-.28-1.42a4.2 4.2 0 0 1-1-.46l-1.34.48-1.84-1.84.48-1.34a4.2 4.2 0 0 1-.46-1L1 9.3V6.7l1.42-.28c.1-.36.26-.7.46-1l-.48-1.34 1.84-1.84 1.34.48c.3-.2.64-.36 1-.46L6.7 1.2ZM8 10.55A2.55 2.55 0 1 0 8 5.45a2.55 2.55 0 0 0 0 5.1Z',
};

function icon(name) {
  return `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="${ICONS[name]}"/></svg>`;
}

function actionButton(label, action, extra = {}) {
  const classes = [extra.primary ? 'primary' : '', extra.danger ? 'danger' : '']
    .filter(Boolean)
    .join(' ');
  return `<button class="${classes}" data-action="${action}" type="button">${icon(action)}<span>${label}</span></button>`;
}

function settingsButton(target, label) {
  return `<button data-open-settings="${target}" type="button" title="${label}" aria-label="${label}">${icon('settings')}<span>Settings</span></button>`;
}

export function renderPanelActions(target, distro) {
  if (target === 'windows' || !distro) {
    return settingsButton('windows', 'Windows settings');
  }

  const running = distro.state === 'Running';
  const changing =
    distro.state === 'Installing' || distro.state === 'Uninstalling';
  const startHere = !running && !changing && distro.isSystem;
  const settingsLabel = `${distroLabel(distro)} settings`;

  return `
    ${startHere ? actionButton('Start', 'start', { primary: true }) : ''}
    ${running ? actionButton('Stop', 'stop') : ''}
    ${changing ? '' : actionButton('Open', 'open', { primary: !startHere })}
    ${running ? actionButton('Files', 'folder') : ''}
    ${
      distro.isDefault || changing ? '' : actionButton('Set default', 'default')
    }
    ${actionButton('Hide', 'hide')}
    ${changing ? '' : actionButton('Export', 'export')}
    ${changing || distro.isSystem ? '' : actionButton('Move', 'move')}
    ${changing ? '' : actionButton('Unregister', 'unregister', { danger: true })}
    ${settingsButton(distro.name, settingsLabel)}
  `;
}

function renderFields(section, context) {
  const rows = (section.fields || [])
    .filter((field) => fieldVisible(field.id, context.target))
    .map((field) => row(field.label, fieldValue(field, context), field.mono))
    .join('');
  if (!rows) {
    return '';
  }
  return `
    <div class="group">
      <h3>${escapeHtml(section.label)}</h3>
      <div class="kv">${rows}</div>
    </div>
  `;
}

function renderPortsTable(title, ports, emptyText) {
  return `
    <div class="group">
      <h3>${escapeHtml(title)}</h3>
      <table>
        <thead><tr><th>Port</th><th>Address</th><th>Process</th></tr></thead>
        <tbody>${emptyText ? `<tr><td colspan="3" class="muted">${escapeHtml(emptyText)}</td></tr>` : portRows(ports)}</tbody>
      </table>
    </div>
  `;
}

function renderWindowsStats(distros) {
  const running = distros.filter((distro) => distro.state === 'Running').length;
  const warnings = distros.reduce((count, distro) => {
    const items = (distro.warnings || []).filter(
      (warning) =>
        !/^(Stopped\.|Installing\.|Uninstalling\.|Reading git)/.test(warning),
    );
    return count + items.length;
  }, 0);
  const defaultName = distros.find((distro) => distro.isDefault)?.name || '-';
  return `
    <div class="stats compact">
      ${Stat('Distros', distros.length)}
      ${Stat('Running', running)}
      ${Stat('Default', defaultName, true)}
      ${Stat('Warnings', warnings)}
    </div>
  `;
}

function renderSection(section, context) {
  if (!sectionVisible(section.id, context.target)) {
    return '';
  }
  if (
    context.distro &&
    !context.distro.inspected &&
    section.kind !== 'warnings' &&
    section.kind !== 'ports'
  ) {
    return '';
  }
  if (section.kind === 'warnings') {
    const warningsHtml = (context.distro.warnings || [])
      .concat(state.data?.alerts || [])
      .map((warning) => `<span class="warn">${escapeHtml(warning)}</span>`)
      .join('');
    return warningsHtml ? `<div class="warns">${warningsHtml}</div>` : '';
  }
  if (section.kind === 'ports') {
    return renderPortsTable(
      section.label,
      context.distro.ports,
      distroRunnable(context.distro) ? '' : 'start the distro to see ports',
    );
  }
  if (section.kind === 'windowsStats') {
    return renderWindowsStats(context.distros);
  }
  if (section.kind === 'windowsPorts') {
    return renderPortsTable(section.label, context.windowsPorts);
  }
  return renderFields(section, context);
}

export function renderWindowsInspector() {
  const data = state.data || {};
  const context = {
    target: 'windows',
    windows: data.windows || {},
    distros: data.distros || [],
    windowsPorts: data.windowsPorts,
  };

  return `
    <div class="inspector-head">
      <h2>This machine</h2>
    </div>
    ${context.windows.error ? `<p class="error">${escapeHtml(context.windows.error)}</p>` : ''}
    ${WINDOWS_SECTIONS.map((section) => renderSection(section, context)).join('')}
  `;
}

export function renderDistroInspector(current) {
  return `
    <div class="inspector-head">
      <div class="inspector-status">
        <span class="pill">${escapeHtml(current.state)} · WSL ${escapeHtml(current.version)}</span>
        ${current.isDefault ? '<span class="pill">default</span>' : ''}
        ${current.isSystem ? '<span class="pill">system</span>' : ''}
      </div>
    </div>
    ${DISTRO_SECTIONS.map((section) => renderSection(section, { distro: current, target: current.name })).join('')}
  `;
}
