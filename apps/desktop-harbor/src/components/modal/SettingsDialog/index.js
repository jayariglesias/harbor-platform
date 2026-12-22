import {
  DISTRO_SECTIONS,
  WINDOWS_SECTIONS,
  displayFlags,
  distroLabel,
} from '../../../core/display.js';
import { selectedTarget } from '../../../core/selection.js';
import { state } from '../../../core/state.js';
import { escapeHtml } from '../../../lib/html.js';

function dialog() {
  return document.getElementById('settingsDialog');
}

function checked(value) {
  return value !== false ? 'checked' : '';
}

function currentPage() {
  return state.settingsPage || 'general';
}

function sectionBlock(section, flags, scope) {
  const sectionOn = flags.inspector?.[section.id] !== false;
  const fields = (section.fields || [])
    .map(
      (field) => `
        <label class="setting-row nested">
          <input type="checkbox" data-scope="${escapeHtml(scope)}" data-field="${escapeHtml(field.id)}" ${checked(flags.fields?.[field.id])} ${sectionOn ? '' : 'disabled'} />
          <span>${escapeHtml(field.label)}</span>
        </label>
      `,
    )
    .join('');
  return `
    <div class="setting-group">
      <label class="setting-row">
        <input type="checkbox" data-scope="${escapeHtml(scope)}" data-section="${escapeHtml(section.id)}" ${checked(flags.inspector?.[section.id])} />
        <span>${escapeHtml(section.label)}</span>
      </label>
      ${fields}
    </div>
  `;
}

function shellOptions(kind, current) {
  const choices =
    kind === 'windows'
      ? [
          { id: 'machine', label: 'This machine' },
          { id: 'powershell', label: 'Windows PowerShell' },
          { id: 'cmd', label: 'Command Prompt' },
        ]
      : [
          ...(kind === 'distro-local'
            ? [{ id: '', label: 'Use general default' }]
            : []),
          { id: 'distro', label: 'Distro shell' },
          { id: 'machine', label: 'This machine' },
          { id: 'powershell', label: 'Windows PowerShell' },
          { id: 'cmd', label: 'Command Prompt' },
        ];
  return choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.id)}" ${choice.id === current ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`,
    )
    .join('');
}

function renderGeneralPage() {
  const distros = state.data?.distros || [];
  const hidden = new Set(state.settings?.hiddenDistros || []);
  const distroRows = distros.length
    ? distros
        .map((distro) => {
          const shown = distroLabel(distro);
          return `
            <label class="setting-row">
              <input type="checkbox" data-distro="${escapeHtml(distro.name)}" ${hidden.has(distro.name) ? '' : 'checked'} />
              <span>${escapeHtml(shown)}${shown !== distro.name ? ` · ${escapeHtml(distro.name)}` : ''}</span>
            </label>
          `;
        })
        .join('')
    : '<p class="muted">No WSL distros found.</p>';

  return `
    <section>
      <h3>Where Harbor appears</h3>
      <p>Keep Harbor on the taskbar, or leave it only in the system tray by the clock. Tray only keeps Harbor running when the window is closed.</p>
      <label class="add-field">
        Show Harbor in
        <select data-window-presence>
          <option value="taskbar" ${state.settings?.windowPresence !== 'tray' ? 'selected' : ''}>Taskbar and system tray</option>
          <option value="tray" ${state.settings?.windowPresence === 'tray' ? 'selected' : ''}>System tray only</option>
        </select>
      </label>
    </section>
    <section>
      <h3>Sidebar list</h3>
      <p>Choose which environments stay visible. Hidden distros stay installed. New distros appear automatically. Settings on the current panel opens that panel.</p>
      <button data-unhide-all type="button">Show every distro</button>
      <label class="setting-row">
        <input type="checkbox" checked disabled />
        <span>Windows</span>
      </label>
      ${distroRows}
      <label class="setting-row">
        <input type="checkbox" data-hide-system ${state.settings?.hideSystemDistros ? 'checked' : ''} />
        <span>Hide system distros such as Docker</span>
      </label>
    </section>
    <section>
      <h3>Default distro shell</h3>
      <p>Distros use this shell until they choose their own. The Windows shell is on the Windows page.</p>
      <label class="add-field">
        Distro shell
        <select data-general-shell="distro">${shellOptions('distro', state.settings?.distroShell || 'distro')}</select>
      </label>
    </section>
    <section>
      <h3>Default distro display</h3>
      <p>New distros use this right-panel layout until they choose their own.</p>
      ${DISTRO_SECTIONS.map((section) =>
        sectionBlock(
          section,
          {
            inspector: state.settings?.inspector,
            fields: state.settings?.fields,
          },
          'general',
        ),
      ).join('')}
    </section>
  `;
}

function renderWindowsPage() {
  return `
    <section>
      <h3>Windows shell</h3>
      <label class="add-field">
        Shell
        <select data-windows-shell>${shellOptions('windows', state.settings?.windowsShell || 'machine')}</select>
      </label>
    </section>
    <section>
      <h3>Windows display</h3>
      <p>Choose what the right panel shows for this machine.</p>
      ${WINDOWS_SECTIONS.map((section) =>
        sectionBlock(
          section,
          {
            inspector: state.settings?.windowsInspector,
            fields: state.settings?.windowsFields,
          },
          'windows',
        ),
      ).join('')}
    </section>
  `;
}

function renderDistroPage(name) {
  const distro = (state.data?.distros || []).find((item) => item.name === name);
  if (!distro) {
    return '<p>That distro is no longer installed.</p>';
  }
  const local = state.settings?.distroSettings?.[name] || {};
  const hidden = (state.settings?.hiddenDistros || []).includes(name);
  const useGeneral = local.useGeneralDisplay !== false;
  const flags = displayFlags(name);
  return `
    <section>
      <h3>This distro</h3>
      <p>These settings belong to ${escapeHtml(distro.name)} only.</p>
      <label class="add-field">
        Display name
        <input class="setting-label" data-label-distro="${escapeHtml(name)}" value="${escapeHtml(state.settings?.distroLabels?.[name] || '')}" placeholder="${escapeHtml(distro.label || distro.name)}" />
      </label>
      <label class="setting-row">
        <input type="checkbox" data-distro="${escapeHtml(name)}" ${hidden ? '' : 'checked'} />
        <span>Show on the sidebar</span>
      </label>
      <label class="add-field">
        Shell
        <select data-distro-shell="${escapeHtml(name)}">${shellOptions('distro-local', local.shell || '')}</select>
      </label>
    </section>
    <section>
      <h3>Display</h3>
      <label class="setting-row">
        <input type="checkbox" data-use-general="${escapeHtml(name)}" ${useGeneral ? 'checked' : ''} />
        <span>Use general display settings</span>
      </label>
      <p>${
        useGeneral
          ? 'This distro follows the default distro display from General.'
          : 'This distro keeps its own right-panel layout.'
      }</p>
      ${
        useGeneral
          ? ''
          : DISTRO_SECTIONS.map((section) =>
              sectionBlock(section, flags, name),
            ).join('')
      }
    </section>
  `;
}

function renderSettingsBody() {
  const page = currentPage();
  const body = document.getElementById('settingsBody');
  const scroll = body.scrollTop;
  const title = document.getElementById('settingsTitle');
  const copy = document.getElementById('settingsCopy');
  const reset = document.getElementById('settingsResetBtn');
  const foot = document.querySelector('#settingsDialog .settings-foot');
  if (page === 'windows') {
    title.textContent = 'Windows settings';
    copy.textContent = 'Shell and display for this machine only.';
    reset.hidden = false;
    reset.textContent = 'Show all fields';
    if (foot) {
      foot.hidden = false;
    }
    body.innerHTML = renderWindowsPage();
    body.scrollTop = scroll;
    return;
  }
  if (page !== 'general') {
    const distro = (state.data?.distros || []).find(
      (item) => item.name === page,
    );
    const local = state.settings?.distroSettings?.[page] || {};
    title.textContent = distro
      ? `${distroLabel(distro)} settings`
      : 'Distro settings';
    copy.textContent = distro
      ? `Name, shell, and display for ${distro.name} only.`
      : 'That distro is no longer installed.';
    reset.hidden = local.useGeneralDisplay !== false;
    reset.textContent = 'Use general display';
    if (foot) {
      foot.hidden = reset.hidden;
    }
    body.innerHTML = renderDistroPage(page);
    body.scrollTop = scroll;
    return;
  }
  title.textContent = 'General settings';
  copy.textContent =
    'Where Harbor appears, the sidebar list, default distro shell, and default distro display.';
  reset.hidden = false;
  reset.textContent = 'Show all fields';
  if (foot) {
    foot.hidden = false;
  }
  body.innerHTML = renderGeneralPage();
  body.scrollTop = scroll;
}

function closeSettingsDialog() {
  const root = dialog();
  if (root) {
    root.hidden = true;
  }
}

export function openSettingsDialog(page) {
  const root = dialog();
  if (!root) {
    return;
  }
  state.settingsPage = page || selectedTarget() || 'general';
  document.getElementById('settingsBody').scrollTop = 0;
  renderSettingsBody();
  root.hidden = false;
  document.getElementById('settingsCloseBtn').focus();
}

export function bindSettingsDialog(onChange) {
  const root = dialog();
  if (!root || root.dataset.bound === 'true') {
    return;
  }
  root.dataset.bound = 'true';

  document.getElementById('settingsCloseBtn').addEventListener('click', () => {
    closeSettingsDialog();
  });
  document.getElementById('settingsResetBtn').addEventListener('click', () => {
    const page = currentPage();
    if (page === 'general') {
      onChange({ resetTarget: 'general' }).catch(() => {});
      return;
    }
    onChange({ resetTarget: page }).catch(() => {});
  });
  root.addEventListener('click', (event) => {
    if (event.target === root) {
      closeSettingsDialog();
      return;
    }
    if (event.target.closest('[data-unhide-all]')) {
      onChange({ hiddenDistros: [], hideSystemDistros: false }).catch(() => {});
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root && !root.hidden) {
      closeSettingsDialog();
    }
  });
  root.addEventListener('change', (event) => {
    const input = event.target;
    if (
      !(input instanceof HTMLInputElement) &&
      !(input instanceof HTMLSelectElement)
    ) {
      return;
    }
    if (input.dataset.generalShell === 'distro') {
      onChange({ distroShell: input.value }).catch(() => {});
      return;
    }
    if (input.dataset.windowPresence !== undefined) {
      onChange({ windowPresence: input.value }).catch(() => {});
      return;
    }
    if (input.dataset.windowsShell !== undefined) {
      onChange({ windowsShell: input.value }).catch(() => {});
      return;
    }
    if (input.dataset.distroShell) {
      onChange({
        distroSettings: { [input.dataset.distroShell]: { shell: input.value } },
      }).catch(() => {});
      return;
    }
    if (input.dataset.labelDistro) {
      onChange({
        distroLabels: { [input.dataset.labelDistro]: input.value },
      }).catch(() => {});
      return;
    }
    if (!(input instanceof HTMLInputElement) || input.type !== 'checkbox') {
      return;
    }
    if (input.dataset.hideSystem !== undefined) {
      onChange({ hideSystemDistros: input.checked }).catch(() => {});
      return;
    }
    if (input.dataset.useGeneral) {
      onChange({
        distroSettings: {
          [input.dataset.useGeneral]: { useGeneralDisplay: input.checked },
        },
      }).catch(() => {});
      return;
    }
    if (input.dataset.distro) {
      const hidden = new Set(state.settings?.hiddenDistros || []);
      if (input.checked) {
        hidden.delete(input.dataset.distro);
      } else {
        hidden.add(input.dataset.distro);
      }
      onChange({ hiddenDistros: [...hidden] }).catch(() => {});
      return;
    }
    if (input.dataset.section) {
      const scope = input.dataset.scope;
      if (scope === 'windows') {
        onChange({
          windowsInspector: { [input.dataset.section]: input.checked },
        }).catch(() => {});
        return;
      }
      if (scope === 'general') {
        onChange({
          inspector: { [input.dataset.section]: input.checked },
        }).catch(() => {});
        return;
      }
      onChange({
        distroSettings: {
          [scope]: {
            useGeneralDisplay: false,
            inspector: { [input.dataset.section]: input.checked },
          },
        },
      }).catch(() => {});
      return;
    }
    if (input.dataset.field) {
      const scope = input.dataset.scope;
      if (scope === 'windows') {
        onChange({
          windowsFields: { [input.dataset.field]: input.checked },
        }).catch(() => {});
        return;
      }
      if (scope === 'general') {
        onChange({
          fields: { [input.dataset.field]: input.checked },
        }).catch(() => {});
        return;
      }
      onChange({
        distroSettings: {
          [scope]: {
            useGeneralDisplay: false,
            fields: { [input.dataset.field]: input.checked },
          },
        },
      }).catch(() => {});
    }
  });
}

export function refreshSettingsDialog() {
  const root = dialog();
  if (root && !root.hidden) {
    renderSettingsBody();
  }
}

export function syncSettingsChrome() {
  const root = dialog();
  if (!root || root.hidden) {
    return;
  }
  const page = currentPage();
  if (page === 'general' || page === 'windows') {
    return;
  }
  const exists = (state.data?.distros || []).some(
    (distro) => distro.name === page,
  );
  if (!exists) {
    renderSettingsBody();
  }
}
