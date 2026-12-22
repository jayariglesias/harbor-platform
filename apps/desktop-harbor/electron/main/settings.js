const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  windowsShell: 'machine',
  distroShell: 'distro',
  hiddenDistros: [],
  distroLabels: {},
  hideSystemDistros: false,
  inspector: {},
  fields: {},
  windowsInspector: {},
  windowsFields: {},
  distroSettings: {},
  windowPresence: 'taskbar',
};

const PRESENCE = new Set(['taskbar', 'tray']);

const SHELLS = new Set(['machine', 'powershell', 'cmd', 'distro']);

function cleanLabelMap(value) {
  const labels = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return labels;
  }
  for (const [key, label] of Object.entries(value)) {
    if (/^[A-Za-z0-9._-]+$/.test(key)) {
      const text = String(label || '').trim();
      if (text) {
        labels[key] = text.slice(0, 40);
      }
    }
  }
  return labels;
}

function cleanNameList(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return [
    ...new Set(
      value.filter((name) => /^[A-Za-z0-9._-]+$/.test(String(name || ''))),
    ),
  ];
}

function cleanFlagMap(value) {
  const flags = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return flags;
  }
  for (const [key, flag] of Object.entries(value)) {
    if (/^[A-Za-z0-9._-]+$/.test(key)) {
      flags[key] = Boolean(flag);
    }
  }
  return flags;
}

function cleanDistroSettings(value) {
  const settings = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return settings;
  }
  for (const [name, item] of Object.entries(value)) {
    if (!/^[A-Za-z0-9._-]+$/.test(name) || !item || typeof item !== 'object') {
      continue;
    }
    settings[name] = {
      shell: SHELLS.has(item.shell) ? item.shell : '',
      useGeneralDisplay: item.useGeneralDisplay !== false,
      inspector: cleanFlagMap(item.inspector),
      fields: cleanFlagMap(item.fields),
    };
  }
  return settings;
}

function normalizeSettings(raw = {}) {
  return {
    ...DEFAULTS,
    ...raw,
    hiddenDistros: cleanNameList(raw.hiddenDistros),
    distroLabels: cleanLabelMap(raw.distroLabels),
    hideSystemDistros: Boolean(raw.hideSystemDistros),
    inspector: cleanFlagMap(raw.inspector),
    fields: cleanFlagMap(raw.fields),
    windowsInspector: cleanFlagMap(raw.windowsInspector),
    windowsFields: cleanFlagMap(raw.windowsFields),
    distroSettings: cleanDistroSettings(raw.distroSettings),
    windowPresence: PRESENCE.has(raw.windowPresence)
      ? raw.windowPresence
      : DEFAULTS.windowPresence,
  };
}

function shellPreference(target, settings = readSettings()) {
  if (target === 'windows') {
    return settings.windowsShell;
  }
  return settings.distroSettings?.[target]?.shell || settings.distroShell;
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function windowsTerminalSettingsPaths() {
  const localAppData = process.env.LOCALAPPDATA || '';
  return [
    path.join(
      localAppData,
      'Packages',
      'Microsoft.WindowsTerminal_8wekyb3d8bbwe',
      'LocalState',
      'settings.json',
    ),
    path.join(localAppData, 'Microsoft', 'Windows Terminal', 'settings.json'),
  ];
}

function expandWindowsEnv(value) {
  return String(value || '').replace(/%([^%]+)%/g, (_, name) => {
    return process.env[name] || process.env[name.toUpperCase()] || '';
  });
}

function parseJsonc(raw) {
  const stripped = String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(stripped);
}

function readMachineShell() {
  const fallback = {
    id: 'machine',
    label: 'This machine',
    file: path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    args: ['-NoLogo'],
    detail: 'Windows PowerShell',
  };

  try {
    const settingsFile = windowsTerminalSettingsPaths().find((file) =>
      fs.existsSync(file),
    );
    if (!settingsFile) {
      return fallback;
    }
    const raw = fs.readFileSync(settingsFile, 'utf8');
    const settings = parseJsonc(raw);
    const profile = (settings.profiles?.list || []).find(
      (item) => item.guid === settings.defaultProfile,
    );
    if (!profile) {
      return fallback;
    }
    const command = expandWindowsEnv(profile.commandline || '').trim();
    if (!command) {
      return {
        ...fallback,
        detail: profile.name || fallback.detail,
      };
    }
    const quoted = command.match(/^"([^"]+)"\s*(.*)$/);
    const file = quoted ? quoted[1] : command.split(/\s+/)[0];
    const rest = quoted ? quoted[2] : command.slice(file.length).trim();
    const resolved =
      file.includes('\\') || file.includes('/')
        ? file
        : file.toLowerCase() === 'powershell.exe' ||
            file.toLowerCase() === 'powershell'
          ? fallback.file
          : file;
    return {
      id: 'machine',
      label: 'This machine',
      file: resolved,
      args: rest
        ? rest.split(/\s+/)
        : resolved.toLowerCase().includes('powershell') ||
            resolved.toLowerCase().includes('pwsh')
          ? ['-NoLogo']
          : [],
      detail: profile.name || path.basename(resolved),
    };
  } catch {
    return fallback;
  }
}

function readSettings() {
  try {
    return normalizeSettings(
      JSON.parse(fs.readFileSync(settingsPath(), 'utf8')),
    );
  } catch {
    return normalizeSettings();
  }
}

function writeSettings(next = {}) {
  const merged = { ...readSettings() };
  if (SHELLS.has(next.windowsShell)) {
    merged.windowsShell = next.windowsShell;
  }
  if (SHELLS.has(next.distroShell)) {
    merged.distroShell = next.distroShell;
  }
  if (PRESENCE.has(next.windowPresence)) {
    merged.windowPresence = next.windowPresence;
  }
  if (next.resetTarget) {
    if (next.resetTarget === 'windows') {
      merged.windowsInspector = {};
      merged.windowsFields = {};
    } else if (next.resetTarget === 'general') {
      merged.inspector = {};
      merged.fields = {};
    } else if (/^[A-Za-z0-9._-]+$/.test(next.resetTarget)) {
      const current = merged.distroSettings[next.resetTarget] || {};
      merged.distroSettings[next.resetTarget] = {
        ...current,
        useGeneralDisplay: true,
        inspector: {},
        fields: {},
      };
    }
  } else {
    if (Object.prototype.hasOwnProperty.call(next, 'hiddenDistros')) {
      merged.hiddenDistros = cleanNameList(next.hiddenDistros);
    }
    if (Object.prototype.hasOwnProperty.call(next, 'distroLabels')) {
      merged.distroLabels = {
        ...merged.distroLabels,
        ...cleanLabelMap(next.distroLabels),
      };
      for (const [name, label] of Object.entries(next.distroLabels || {})) {
        if (!String(label || '').trim()) {
          delete merged.distroLabels[name];
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(next, 'hideSystemDistros')) {
      merged.hideSystemDistros = Boolean(next.hideSystemDistros);
    }
    if (Object.prototype.hasOwnProperty.call(next, 'inspector')) {
      merged.inspector = {
        ...merged.inspector,
        ...cleanFlagMap(next.inspector),
      };
    }
    if (Object.prototype.hasOwnProperty.call(next, 'fields')) {
      merged.fields = {
        ...merged.fields,
        ...cleanFlagMap(next.fields),
      };
    }
    if (Object.prototype.hasOwnProperty.call(next, 'windowsInspector')) {
      merged.windowsInspector = {
        ...merged.windowsInspector,
        ...cleanFlagMap(next.windowsInspector),
      };
    }
    if (Object.prototype.hasOwnProperty.call(next, 'windowsFields')) {
      merged.windowsFields = {
        ...merged.windowsFields,
        ...cleanFlagMap(next.windowsFields),
      };
    }
    if (next.replaceDistroSettings) {
      merged.distroSettings = cleanDistroSettings(next.distroSettings);
    } else if (Object.prototype.hasOwnProperty.call(next, 'distroSettings')) {
      const incoming = cleanDistroSettings(next.distroSettings);
      for (const [name, item] of Object.entries(next.distroSettings || {})) {
        if (!/^[A-Za-z0-9._-]+$/.test(name)) {
          continue;
        }
        const current = merged.distroSettings[name] || {
          shell: '',
          useGeneralDisplay: true,
          inspector: {},
          fields: {},
        };
        merged.distroSettings[name] = {
          shell:
            item && Object.prototype.hasOwnProperty.call(item, 'shell')
              ? incoming[name]?.shell || ''
              : current.shell,
          useGeneralDisplay:
            item &&
            Object.prototype.hasOwnProperty.call(item, 'useGeneralDisplay')
              ? Boolean(item.useGeneralDisplay)
              : current.useGeneralDisplay,
          inspector: {
            ...current.inspector,
            ...cleanFlagMap(item?.inspector),
          },
          fields: {
            ...current.fields,
            ...cleanFlagMap(item?.fields),
          },
        };
      }
    }
  }
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  const payload = JSON.stringify(merged, null, 2);
  const tempPath = `${settingsPath()}.tmp`;
  fs.writeFileSync(tempPath, payload);
  fs.copyFileSync(tempPath, settingsPath());
  fs.unlinkSync(tempPath);
  return merged;
}

function shellChoices(target) {
  const machine = readMachineShell();
  const choices = [
    {
      id: 'machine',
      label: `This machine · ${machine.detail}`,
    },
    { id: 'powershell', label: 'Windows PowerShell' },
    { id: 'cmd', label: 'Command Prompt' },
  ];
  if (target && target !== 'windows') {
    choices.unshift({ id: 'distro', label: 'Distro shell' });
  }
  return choices;
}

function resolveShell(target, preference) {
  const machine = readMachineShell();
  if (target !== 'windows' && preference === 'distro') {
    return {
      file: 'wsl.exe',
      args: ['-d', target, '--cd', '~'],
      label: `${target} shell`,
    };
  }
  if (preference === 'cmd') {
    return {
      file: process.env.ComSpec || 'cmd.exe',
      args: [],
      label: 'Command Prompt',
    };
  }
  if (preference === 'powershell') {
    return {
      file: path.join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      ),
      args: ['-NoLogo'],
      label: 'Windows PowerShell',
    };
  }
  return machine;
}

module.exports = {
  readMachineShell,
  readSettings,
  resolveShell,
  shellChoices,
  shellPreference,
  writeSettings,
};
