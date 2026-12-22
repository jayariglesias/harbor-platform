import { state } from './state.js';

function readPath(source, path) {
  return String(path || '')
    .split('.')
    .filter(Boolean)
    .reduce((value, key) => value?.[key], source);
}

export function fieldValue(field, context = {}) {
  if (typeof field.value === 'function') {
    return field.value(context) || '';
  }
  const distro = context.distro || {};
  if (field.when === 'running' && distro.state !== 'Running') {
    return '';
  }
  let value = '';
  if (field.fact) {
    value = distro.facts?.[field.fact] || '';
  } else if (field.tool) {
    value = distro.tools?.[field.tool] || '';
  } else if (field.from) {
    value =
      readPath(context, field.from) ||
      readPath(distro, field.from) ||
      readPath(context.windows, field.from) ||
      '';
  }
  if (!value && field.fallback) {
    return field.fallback;
  }
  return value || '';
}

export const DISTRO_SECTIONS = [
  { id: 'warnings', label: 'Warnings', kind: 'warnings' },
  {
    id: 'system',
    label: 'System',
    fields: [
      { id: 'system.hostname', label: 'Hostname', fact: 'HOST', mono: true },
      { id: 'system.user', label: 'User', fact: 'USER', mono: true },
      { id: 'system.os', label: 'OS', fact: 'OS' },
      { id: 'system.uptime', label: 'Uptime', fact: 'UPTIME' },
      { id: 'system.disk', label: 'Disk', fact: 'DISK' },
    ],
  },
  {
    id: 'git',
    label: 'Git',
    fields: [
      { id: 'git.name', label: 'Name', fact: 'GIT_NAME' },
      { id: 'git.email', label: 'Email', fact: 'GIT_EMAIL', mono: true },
      { id: 'git.credential', label: 'Credential', fact: 'GIT_CREDENTIAL' },
      { id: 'git.binary', label: 'Binary', fact: 'GIT_PATH', mono: true },
    ],
  },
  {
    id: 'toolchain',
    label: 'Toolchain',
    fields: [
      { id: 'toolchain.nvm', label: 'nvm', fact: 'NVM_VERSION', mono: true },
      { id: 'toolchain.node', label: 'Node', fact: 'NODE_VERSION', mono: true },
      {
        id: 'toolchain.nodePath',
        label: 'Node binary',
        fact: 'NODE_PATH',
        mono: true,
      },
      { id: 'toolchain.npm', label: 'npm', fact: 'NPM_VERSION', mono: true },
      { id: 'toolchain.pnpm', label: 'pnpm', fact: 'PNPM_VERSION', mono: true },
      {
        id: 'toolchain.firebase',
        label: 'Firebase',
        fact: 'FIREBASE_VERSION',
        mono: true,
      },
      {
        id: 'toolchain.firebaseAccount',
        label: 'Firebase account',
        fact: 'FIREBASE_ACCOUNT',
        mono: true,
        when: 'running',
        fallback: 'logged out',
      },
      {
        id: 'toolchain.firebasePath',
        label: 'Firebase binary',
        fact: 'FIREBASE_PATH',
        mono: true,
      },
      {
        id: 'toolchain.wrangler',
        label: 'Cloudflare',
        fact: 'WRANGLER_VERSION',
        mono: true,
      },
      {
        id: 'toolchain.wranglerAccount',
        label: 'Cloudflare account',
        fact: 'WRANGLER_ACCOUNT',
        mono: true,
        when: 'running',
        fallback: 'logged out',
      },
      {
        id: 'toolchain.wranglerPath',
        label: 'Cloudflare binary',
        fact: 'WRANGLER_PATH',
        mono: true,
      },
    ],
  },
  {
    id: 'postgres',
    label: 'Postgres',
    fields: [
      { id: 'postgres.version', label: 'Version', fact: 'PSQL_VERSION' },
      { id: 'postgres.port', label: 'Port', fact: 'PG_PORT', mono: true },
      { id: 'postgres.status', label: 'Status', fact: 'PG_READY' },
    ],
  },
  { id: 'ports', label: 'Listening ports', kind: 'ports' },
];

export const WINDOWS_SECTIONS = [
  { id: 'windowsStats', label: 'Summary', kind: 'windowsStats' },
  {
    id: 'windowsIdentity',
    label: 'Windows identity',
    fields: [
      {
        id: 'windows.hostname',
        label: 'Hostname',
        from: 'windows.hostname',
        mono: true,
      },
      { id: 'windows.gitName', label: 'Git name', from: 'windows.gitName' },
      {
        id: 'windows.gitEmail',
        label: 'Git email',
        from: 'windows.gitEmail',
        mono: true,
      },
      { id: 'windows.node', label: 'Node', from: 'windows.node', mono: true },
      { id: 'windows.npm', label: 'npm', from: 'windows.npm', mono: true },
    ],
  },
  { id: 'windowsPorts', label: 'Windows ports', kind: 'windowsPorts' },
];

export function displayFlags(target = state.selected || 'windows') {
  const settings = state.settings || {};
  if (target === 'windows') {
    return {
      inspector: settings.windowsInspector || {},
      fields: settings.windowsFields || {},
    };
  }
  const local = settings.distroSettings?.[target];
  if (local && local.useGeneralDisplay === false) {
    return {
      inspector: local.inspector || {},
      fields: local.fields || {},
    };
  }
  return {
    inspector: settings.inspector || {},
    fields: settings.fields || {},
  };
}

export function sectionVisible(id, target) {
  return displayFlags(target).inspector?.[id] !== false;
}

export function fieldVisible(id, target) {
  return displayFlags(target).fields?.[id] !== false;
}

function distroVisible(name) {
  if ((state.settings?.hiddenDistros || []).includes(name)) {
    return false;
  }
  if (state.settings?.hideSystemDistros) {
    const distro = (state.data?.distros || []).find(
      (item) => item.name === name,
    );
    if (distro?.isSystem) {
      return false;
    }
  }
  return true;
}

export function distroLabel(distro) {
  if (!distro) {
    return '';
  }
  return (
    state.settings?.distroLabels?.[distro.name] || distro.label || distro.name
  );
}

function matchesDistroFilter(distro, query) {
  const text = String(query || '')
    .trim()
    .toLowerCase();
  if (!text) {
    return true;
  }
  return [distro.name, distro.label, distroLabel(distro), distro.state]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(text));
}

export function visibleDistros(distros, query = state.distroFilter) {
  const hideSystem = Boolean(state.settings?.hideSystemDistros);
  return (distros || []).filter(
    (distro) =>
      distroVisible(distro.name) &&
      (!hideSystem || !distro.isSystem) &&
      matchesDistroFilter(distro, query),
  );
}

export function hiddenDistroCount(distros) {
  return (distros || []).filter(
    (distro) => !visibleDistros([distro], '').length,
  ).length;
}
