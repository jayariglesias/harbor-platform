const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scriptsDir } = require('./paths');

const SCRIPTS_DIR = scriptsDir();

const cache = {
  distros: {},
  windows: null,
  alerts: [],
};

let wslChain = Promise.resolve();
let shuttingDown = false;
let inspectTotal = 0;
const inspectCount = new Map();
const mutating = new Set();

function withWslLock(task) {
  const next = wslChain.then(task, task);
  wslChain = next.catch(() => {});
  return next;
}

function beginInspect(name) {
  inspectCount.set(name, (inspectCount.get(name) || 0) + 1);
  inspectTotal += 1;
}

function endInspect(name) {
  inspectCount.set(name, Math.max(0, (inspectCount.get(name) || 1) - 1));
  inspectTotal = Math.max(0, inspectTotal - 1);
}

function isBlocked(name) {
  return shuttingDown || mutating.has(name);
}

async function waitForInspects(name) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const count = name ? inspectCount.get(name) || 0 : inspectTotal;
    if (count === 0) {
      return;
    }
    await sleep(100);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForState(name, expected) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const listed = await listDistros();
    const distro = listed.distros.find((item) => item.name === name);
    if (!distro || distro.state === expected) {
      return distro || null;
    }
    await sleep(250);
  }
  return null;
}

async function waitForAllStopped() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const listed = await listDistros();
    if (listed.distros.every((distro) => distro.state !== 'Running')) {
      return listed;
    }
    await sleep(250);
  }
  return listDistros();
}

function toWslPath(windowsPath) {
  return windowsPath
    .replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`)
    .replace(/\\/g, '/');
}

function decodeOutput(buffer) {
  if (!buffer || buffer.length === 0) {
    return '';
  }
  if (buffer.includes(0)) {
    return buffer.toString('utf16le');
  }
  return buffer.toString('utf8');
}

function run(command, args, timeout = 20000) {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        windowsHide: true,
        encoding: 'buffer',
        maxBuffer: 2 * 1024 * 1024,
        timeout,
      },
      (error, stdout, stderr) => {
        const out = decodeOutput(stdout);
        const err = decodeOutput(stderr);
        if (error) {
          reject(new Error(err.trim() || out.trim() || error.message));
          return;
        }
        resolve(out);
      },
    );
  });
}

function parseDistros(raw) {
  const distros = [];
  for (const line of raw.split(/\r?\n/)) {
    const starred = line.includes('*');
    const clean = line.replace(/\0/g, '').replace(/^\*/, '').trim();
    if (!clean || clean.startsWith('NAME')) {
      continue;
    }
    const parts = clean.split(/\s+/);
    if (parts.length < 3) {
      continue;
    }
    const name = parts[0];
    distros.push({
      name,
      label: name,
      state: parts[1],
      version: parts[2],
      isDefault: starred,
      isSystem: /docker|podman|rancher/i.test(name),
    });
  }
  return distros;
}

function visiblePorts(ports, pgPort) {
  return (ports || []).filter(
    (port) =>
      (port.process && port.process !== 'unknown') ||
      (pgPort && port.port === String(pgPort)),
  );
}

function parsePorts(raw) {
  const ports = [];
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim();
    const parts = text.split(/\s+/);
    if (parts.length < 4) {
      continue;
    }
    const local = parts[3];
    const splitAt = local.lastIndexOf(':');
    if (splitAt < 0) {
      continue;
    }
    const port = local.slice(splitAt + 1);
    if (port === '53') {
      continue;
    }
    const match = text.match(/users:\(\("([^"]+)"/);
    const processName = match ? match[1] : 'unknown';
    ports.push({
      address: local.slice(0, splitAt),
      port,
      process: processName,
    });
  }
  return ports;
}

function parseKv(raw) {
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const index = line.indexOf('=');
    if (index < 1) {
      continue;
    }
    values[line.slice(0, index)] = line.slice(index + 1).trim();
  }
  return values;
}

function pathKind(filePath) {
  if (!filePath) {
    return 'missing';
  }
  if (filePath.includes('/mnt/c/')) {
    return 'windows';
  }
  return 'linux';
}

function firebaseAccount(text) {
  if (!text || /No authorized accounts/i.test(text)) {
    return '';
  }
  const match =
    text.match(/Logged in as ([^\s]+)/i) || text.match(/([^\s]+@[^\s]+)/);
  if (match) {
    return match[1].replace(/[.,;]+$/, '');
  }
  return /logged in/i.test(text) ? 'logged in' : '';
}

function cloudflareAccount(text) {
  if (!text) {
    return '';
  }
  if (/not authenticated|not logged in/i.test(text)) {
    return '';
  }
  const match = text.match(
    /(?:associated with the email|logged in as|email)\s+([^\s]+@[^\s]+)/i,
  );
  if (match) {
    return match[1].replace(/[.,;]+$/, '');
  }
  return /logged in|authenticated|associated with/i.test(text)
    ? 'logged in'
    : '';
}

async function getWindowsIdentity() {
  const script = `
    $name = git config --global user.name
    $email = git config --global user.email
    $node = node -v
    $npm = npm -v
    $hostName = hostname
    [pscustomobject]@{
      gitName = $name
      gitEmail = $email
      node = $node
      npm = $npm
      hostname = $hostName
    } | ConvertTo-Json -Compress
  `;
  try {
    const raw = await run(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      15000,
    );
    return JSON.parse(raw);
  } catch (error) {
    return { error: error.message };
  }
}

async function getWindowsPorts() {
  const script = `
    $rows = @()
    $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
      Where-Object { $_.LocalAddress -in @('127.0.0.1', '0.0.0.0', '::', '::1') }
    foreach ($listener in $listeners) {
      $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
      $processName = if ($process) { $process.ProcessName } else { '' }
      $portNumber = [int]$listener.LocalPort
      $isDevPort = $portNumber -ge 3000 -and $portNumber -le 9999 -and $portNumber -notin @(5040, 7680)
      $isInteresting = $processName -in @('wslrelay', 'postgres', 'node', 'python', 'mongod')
      if ($processName -eq 'electron') { continue }
      if (-not ($isDevPort -or $isInteresting)) { continue }
      $rows += [pscustomobject]@{
        address = $listener.LocalAddress
        port = [string]$portNumber
        process = $processName
      }
    }
    $rows | Sort-Object { [int]$_.port }, address -Unique | ConvertTo-Json -Compress
  `;
  try {
    const raw = await run(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      15000,
    );
    if (!raw.trim()) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

async function currentDistro(name) {
  const listed = await listDistros();
  return listed.distros.find((item) => item.name === name) || null;
}

function emptyLive() {
  return {
    hostname: '',
    uptime: '',
    pgReady: '',
    pgPort: '',
    ports: [],
    ok: false,
  };
}

function parseLive(raw) {
  const marker = '---PORTS---';
  const index = raw.indexOf(marker);
  const facts = parseKv(index >= 0 ? raw.slice(0, index) : raw);
  const ports = index >= 0 ? parsePorts(raw.slice(index + marker.length)) : [];
  return {
    hostname: facts.HOST || '',
    uptime: facts.UPTIME || '',
    pgReady: facts.PG || '',
    pgPort: facts.PG_PORT || '',
    ports: visiblePorts(ports, facts.PG_PORT),
    ok: true,
  };
}

async function inspectLive(distro) {
  if (isBlocked(distro.name) || distro.state !== 'Running' || distro.isSystem) {
    return emptyLive();
  }

  beginInspect(distro.name);
  try {
    const latest = await currentDistro(distro.name);
    if (
      isBlocked(distro.name) ||
      !latest ||
      latest.state !== 'Running' ||
      latest.isSystem
    ) {
      return emptyLive();
    }
    const raw = await run(
      'wsl.exe',
      [
        '-d',
        distro.name,
        '-u',
        'root',
        '--',
        'bash',
        toWslPath(path.join(SCRIPTS_DIR, 'live.sh')),
      ],
      8000,
    );
    if (isBlocked(distro.name)) {
      return emptyLive();
    }
    return parseLive(raw);
  } catch {
    return emptyLive();
  } finally {
    endInspect(distro.name);
  }
}

async function listDistros() {
  try {
    return {
      distros: parseDistros(
        await run('wsl.exe', ['--list', '--verbose', '--all']),
      ),
      error: '',
    };
  } catch (error) {
    const message = error.message || 'WSL is not available.';
    if (
      /no installed distributions|wsl\.exe.*not recognized|not found/i.test(
        message,
      )
    ) {
      return { distros: [], error: '' };
    }
    return { distros: [], error: message };
  }
}

function missingScriptWarning() {
  const inspectPath = path.join(SCRIPTS_DIR, 'inspect.sh');
  const livePath = path.join(SCRIPTS_DIR, 'live.sh');
  if (!fs.existsSync(inspectPath) || !fs.existsSync(livePath)) {
    return 'Harbor helper scripts are missing from the scripts folder.';
  }
  return '';
}

function stoppedInspect(distro) {
  return {
    ...distro,
    inspected: false,
    warnings: distro.isSystem
      ? []
      : distro.state === 'Running'
        ? []
        : [
            distro.state === 'Installing' || distro.state === 'Uninstalling'
              ? `${distro.state}. Harbor will read it when WSL finishes.`
              : 'Stopped. Start it to read git, Node, and ports.',
          ],
    ports: [],
    tools: {},
    facts: {},
  };
}

async function inspectDistro(distro) {
  if (isBlocked(distro.name)) {
    return cache.distros[distro.name] || stoppedInspect(distro);
  }

  beginInspect(distro.name);
  try {
    const latest = (await currentDistro(distro.name)) || distro;
    distro = latest;
    if (
      isBlocked(distro.name) ||
      distro.state !== 'Running' ||
      distro.isSystem
    ) {
      return stoppedInspect(distro);
    }

    const scriptWarning = missingScriptWarning();
    const scriptPath = toWslPath(path.join(SCRIPTS_DIR, 'inspect.sh'));
    let facts = {};
    let ports = [];
    let inspectError = scriptWarning;

    if (!scriptWarning && !isBlocked(distro.name)) {
      try {
        facts = parseKv(
          await run(
            'wsl.exe',
            ['-d', distro.name, '--', 'bash', scriptPath],
            25000,
          ),
        );
      } catch (error) {
        inspectError = error.message;
      }
    }

    const afterInspect = await currentDistro(distro.name);
    if (
      isBlocked(distro.name) ||
      !afterInspect ||
      afterInspect.state !== 'Running'
    ) {
      return stoppedInspect(afterInspect || { ...distro, state: 'Stopped' });
    }

    try {
      ports = visiblePorts(
        parsePorts(
          await run(
            'wsl.exe',
            ['-d', distro.name, '-u', 'root', '--', 'ss', '-tlnpH'],
            15000,
          ),
        ),
        facts.PG_PORT,
      );
    } catch {
      ports = [];
    }

    facts.FIREBASE_ACCOUNT = firebaseAccount(facts.FIREBASE_LOGIN || '');
    facts.WRANGLER_ACCOUNT = cloudflareAccount(facts.WRANGLER_LOGIN || '');

    const tools = {
      nodePath: facts.NODE_PATH || '',
      node: facts.NODE_VERSION || '',
      npmPath: facts.NPM_PATH || '',
      npm: facts.NPM_VERSION || '',
      pnpmPath: facts.PNPM_PATH || '',
      pnpm: facts.PNPM_VERSION || '',
      nvm: facts.NVM_VERSION || '',
      firebasePath: facts.FIREBASE_PATH || '',
      firebase: facts.FIREBASE_VERSION || '',
      firebaseAccount: facts.FIREBASE_ACCOUNT,
      wranglerPath: facts.WRANGLER_PATH || '',
      wrangler: facts.WRANGLER_VERSION || '',
      wranglerAccount: facts.WRANGLER_ACCOUNT,
      gitPath: facts.GIT_PATH || '',
      git: facts.GIT_VERSION || '',
      gitName: facts.GIT_NAME || '',
      gitEmail: facts.GIT_EMAIL || '',
      gitCredential: facts.GIT_CREDENTIAL || '',
      psql: facts.PSQL_VERSION || '',
      pgReady: facts.PG_READY || '',
      pgPort: facts.PG_PORT || '',
    };

    const warnings = [];
    if (inspectError) {
      warnings.push(inspectError);
    }
    if (!tools.gitName || !tools.gitEmail) {
      warnings.push('Global Git identity is not set.');
    }
    if (
      pathKind(tools.nodePath) === 'windows' ||
      pathKind(tools.npmPath) === 'windows'
    ) {
      warnings.push('Node or npm is coming from Windows, not this distro.');
    }
    if (pathKind(tools.firebasePath) === 'windows') {
      warnings.push('Firebase CLI is the Windows copy. Logins will be shared.');
    }
    if (!tools.firebaseAccount && pathKind(tools.firebasePath) === 'linux') {
      warnings.push('Firebase CLI is installed and logged out.');
    }
    if (pathKind(tools.wranglerPath) === 'windows') {
      warnings.push(
        'Cloudflare CLI is the Windows copy. Logins will be shared.',
      );
    }
    if (!tools.wrangler) {
      warnings.push('Cloudflare CLI is not installed in this distro.');
    }
    if (!tools.wranglerAccount && pathKind(tools.wranglerPath) === 'linux') {
      warnings.push('Cloudflare CLI is installed and logged out.');
    }
    if (!tools.node) {
      warnings.push('Node is not installed in this distro.');
    }
    const windowsHost = String(
      (cache.windows && cache.windows.hostname) || os.hostname() || '',
    ).toLowerCase();
    if (facts.HOST && windowsHost && facts.HOST.toLowerCase() === windowsHost) {
      warnings.push('Hostname still matches the Windows computer name.');
    }

    return {
      ...distro,
      inspected: true,
      hostname: facts.HOST || '',
      user: facts.USER || '',
      os: facts.OS || '',
      disk: facts.DISK || '',
      uptime: facts.UPTIME || '',
      facts,
      tools,
      ports,
      warnings,
    };
  } finally {
    endInspect(distro.name);
  }
}

function buildAlerts(distros) {
  const emails = distros
    .map((distro) => distro.tools?.gitEmail)
    .filter(Boolean);
  const duplicateEmails = emails.filter(
    (email, index) => emails.indexOf(email) !== index,
  );
  return duplicateEmails.length
    ? [
        `These distros share a Git email: ${[...new Set(duplicateEmails)].join(', ')}`,
      ]
    : [];
}

async function getStatus() {
  const listed = await listDistros();
  const distros = await Promise.all(
    listed.distros.map((distro) => inspectDistro(distro)),
  );
  const windows = await getWindowsIdentity();
  const windowsPorts = await getWindowsPorts();
  const alerts = buildAlerts(distros);

  cache.distros = Object.fromEntries(
    distros.map((distro) => [distro.name, distro]),
  );
  cache.windows = windows;
  cache.alerts = alerts;

  return {
    distros,
    windows,
    windowsPorts,
    alerts,
    error: listed.error,
    mode: 'full',
    scannedAt: Date.now(),
  };
}

async function inspectNamed(name) {
  assertName(name);
  const listed = await listDistros();
  const distro = listed.distros.find((item) => item.name === name);
  if (!distro) {
    throw new Error('That distro is no longer installed.');
  }
  const inspected = await inspectDistro(distro);
  cache.distros[name] = inspected;
  cache.alerts = buildAlerts(Object.values(cache.distros));
  return inspected;
}

let windowsPortCache = [];
let windowsPortAt = 0;

async function getLiveStatus() {
  const listed = await listDistros();
  if (Date.now() - windowsPortAt > 6000) {
    windowsPortCache = await getWindowsPorts();
    windowsPortAt = Date.now();
  }
  const windowsPorts = windowsPortCache;
  const liveNames = new Set(listed.distros.map((distro) => distro.name));
  for (const name of Object.keys(cache.distros)) {
    if (!liveNames.has(name)) {
      delete cache.distros[name];
    }
  }

  const distros = await Promise.all(
    listed.distros.map(async (distro) => {
      const cached = cache.distros[distro.name] || {};
      if (distro.state !== 'Running' || distro.isSystem) {
        const stopped = {
          ...cached,
          ...distro,
          hostname: '',
          user: '',
          os: '',
          disk: '',
          uptime: '',
          ports: [],
          tools: {},
          facts: {},
          inspected: false,
          needsInspect: false,
          warnings: distro.isSystem
            ? []
            : distro.state === 'Installing' || distro.state === 'Uninstalling'
              ? [`${distro.state}. Harbor will read it when WSL finishes.`]
              : ['Stopped. Start it to read git, Node, and ports.'],
        };
        cache.distros[distro.name] = stopped;
        return stopped;
      }

      const live = await inspectLive(distro);
      const tools = { ...(cached.tools || {}) };
      const facts = { ...(cached.facts || {}) };
      if (live.hostname) {
        facts.HOST = live.hostname;
      }
      if (live.uptime) {
        facts.UPTIME = live.uptime;
      }
      if (live.pgReady) {
        tools.pgReady = live.pgReady;
        facts.PG_READY = live.pgReady;
      }
      if (live.pgPort) {
        tools.pgPort = live.pgPort;
        facts.PG_PORT = live.pgPort;
      }
      const startedFresh = !cached.inspected;
      const merged = {
        ...cached,
        ...distro,
        hostname: live.hostname || cached.hostname || '',
        uptime: live.uptime || cached.uptime || '',
        facts,
        tools,
        ports: live.ok ? live.ports : cached.ports || [],
        warnings: startedFresh
          ? ['Reading git, Node, and ports…']
          : cached.warnings || [],
        inspected: Boolean(cached.inspected),
        needsInspect: startedFresh,
      };
      cache.distros[distro.name] = merged;
      return merged;
    }),
  );

  cache.alerts = buildAlerts(distros);

  return {
    distros,
    windows: cache.windows || (await getWindowsIdentity()),
    windowsPorts,
    alerts: cache.alerts,
    error: listed.error,
    mode: 'live',
    scannedAt: Date.now(),
  };
}

function assertName(name) {
  if (!/^[A-Za-z0-9._-]+$/.test(name || '')) {
    throw new Error('Unknown distro');
  }
}

async function requireDistro(name) {
  assertName(name);
  const listed = await listDistros();
  if (listed.error) {
    throw new Error(listed.error);
  }
  const distro = listed.distros.find((item) => item.name === name);
  if (!distro) {
    throw new Error('That distro is no longer installed.');
  }
  return distro;
}

async function runAction(action, name) {
  return withWslLock(() => runActionNow(action, name));
}

async function canOpenTerminal(name) {
  if (name === 'windows') {
    return { ok: true };
  }
  assertName(name);
  if (isBlocked(name)) {
    return {
      ok: false,
      reason: 'This distro is changing state. Try again in a moment.',
    };
  }
  const listed = await listDistros();
  if (listed.error) {
    return { ok: false, reason: listed.error };
  }
  const distro = listed.distros.find((item) => item.name === name);
  if (!distro) {
    return { ok: false, reason: 'That distro is no longer installed.' };
  }
  if (distro.isSystem) {
    return {
      ok: false,
      reason: 'System distros stay closed here. Use Open if you need a shell.',
    };
  }
  if (distro.state !== 'Running') {
    return {
      ok: false,
      reason: 'Start this distro before opening a terminal.',
    };
  }
  return { ok: true };
}

async function runActionNow(action, name) {
  if (action === 'shutdown') {
    shuttingDown = true;
    try {
      await waitForInspects();
      await run('wsl.exe', ['--shutdown']);
      const listed = await waitForAllStopped();
      if (listed.distros.some((distro) => distro.state === 'Running')) {
        throw new Error('WSL did not shut down every distro.');
      }
      cache.distros = {};
      return { ok: true };
    } finally {
      shuttingDown = false;
    }
  }

  const distro = await requireDistro(name);

  if (action === 'open') {
    const terminal = spawn(
      'wt.exe',
      ['-w', '0', 'nt', '--title', name, 'wsl.exe', '-d', name],
      {
        detached: true,
        stdio: 'ignore',
      },
    );
    terminal.on('error', () => {
      spawn('wsl.exe', ['-d', name], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    });
    terminal.unref();
    return { ok: true };
  }
  if (action === 'start') {
    mutating.add(name);
    try {
      await run('wsl.exe', ['-d', name, '--', 'true']);
      const started = await waitForState(name, 'Running');
      if (!started || started.state !== 'Running') {
        throw new Error(`${name} did not start.`);
      }
      return { ok: true };
    } finally {
      mutating.delete(name);
    }
  }
  if (action === 'stop') {
    mutating.add(name);
    try {
      await waitForInspects(name);
      await run('wsl.exe', ['--terminate', name]);
      const stopped = await waitForState(name, 'Stopped');
      if (stopped && stopped.state !== 'Stopped') {
        throw new Error(`${name} did not stop.`);
      }
      cache.distros[name] = {
        ...(cache.distros[name] || { name }),
        state: 'Stopped',
        inspected: false,
        hostname: '',
        uptime: '',
        ports: [],
        tools: {},
        warnings: ['Stopped. Start it to read git, Node, and ports.'],
      };
      return { ok: true };
    } finally {
      mutating.delete(name);
    }
  }
  if (action === 'folder') {
    if (distro.state !== 'Running') {
      throw new Error('Start this distro before opening its files.');
    }
    spawn('explorer.exe', [`\\\\wsl$\\${name}\\`], {
      detached: true,
      stdio: 'ignore',
    }).unref();
    return { ok: true };
  }
  if (action === 'default') {
    await run('wsl.exe', ['--set-default', name]);
    return { ok: true };
  }
  if (action === 'unregister') {
    mutating.add(name);
    try {
      await waitForInspects(name);
      await run('wsl.exe', ['--terminate', name]).catch(() => {});
      await run('wsl.exe', ['--unregister', name], 60000);
      delete cache.distros[name];
      return { ok: true };
    } finally {
      mutating.delete(name);
    }
  }
  throw new Error('Unknown action');
}

function parseOnlineDistros(raw) {
  const distros = [];
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.replace(/\0/g, '').trim();
    if (
      !clean ||
      clean.startsWith('NAME') ||
      /following is a list|install using/i.test(clean)
    ) {
      continue;
    }
    const parts = clean.split(/\s{2,}/);
    const id = parts[0];
    if (!/^[A-Za-z0-9._-]+$/.test(id)) {
      continue;
    }
    distros.push({
      id,
      label: parts.slice(1).join(' ') || id,
    });
  }
  return distros;
}

async function listOnlineDistros() {
  try {
    return parseOnlineDistros(
      await run('wsl.exe', ['--list', '--online'], 30000),
    );
  } catch (error) {
    throw new Error(error.message || 'Could not read the WSL install catalog.');
  }
}

function assertLocation(location) {
  if (!location || !/^[A-Za-z]:\\/.test(location)) {
    throw new Error('Choose a Windows folder for this distro.');
  }
}

function assertEmptyLocation(location) {
  assertLocation(location);
  if (!fs.existsSync(location)) {
    return;
  }
  const entries = fs
    .readdirSync(location)
    .filter((entry) => entry !== '.' && entry !== '..');
  if (entries.length) {
    throw new Error('That folder is not empty. Choose an empty folder.');
  }
}

function assertFile(filePath, extensions, message) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(message);
  }
  const lower = filePath.toLowerCase();
  if (!extensions.some((ext) => lower.endsWith(ext))) {
    throw new Error(`Choose a ${extensions.join(', ')} file.`);
  }
}

async function addDistroNow(payload = {}) {
  const name = String(payload.name || '').trim();
  assertName(name);
  const listed = await listDistros();
  if (listed.error) {
    throw new Error(listed.error);
  }
  if (listed.distros.some((distro) => distro.name === name)) {
    throw new Error(`${name} is already installed.`);
  }

  const mode = payload.mode;
  mutating.add(name);
  try {
    if (mode === 'install') {
      const distro = String(payload.distro || '').trim();
      if (!/^[A-Za-z0-9._-]+$/.test(distro)) {
        throw new Error('Choose a distribution to install.');
      }
      assertEmptyLocation(payload.location);
      fs.mkdirSync(payload.location, { recursive: true });
      await run(
        'wsl.exe',
        [
          '--install',
          distro,
          '--name',
          name,
          '--location',
          payload.location,
          '--no-launch',
          '--web-download',
        ],
        600000,
      );
    } else if (mode === 'install-file') {
      assertFile(
        payload.file,
        ['.wsl', '.tar', '.tar.gz', '.gz', '.tar.xz', '.xz', '.vhdx'],
        'Choose a local WSL file to install.',
      );
      assertEmptyLocation(payload.location);
      fs.mkdirSync(payload.location, { recursive: true });
      await run(
        'wsl.exe',
        [
          '--install',
          '--from-file',
          payload.file,
          '--name',
          name,
          '--location',
          payload.location,
          '--no-launch',
        ],
        600000,
      );
    } else if (mode === 'import-tar' || mode === 'import-vhd') {
      assertEmptyLocation(payload.location);
      if (mode === 'import-tar') {
        assertFile(
          payload.file,
          ['.tar', '.tar.gz', '.gz', '.tar.xz', '.xz'],
          'Choose a tar archive to import.',
        );
      } else {
        assertFile(
          payload.file,
          ['.vhdx', '.vhd'],
          'Choose a VHDX file to import.',
        );
      }
      fs.mkdirSync(payload.location, { recursive: true });
      const args = [
        '--import',
        name,
        payload.location,
        payload.file,
        '--version',
        '2',
      ];
      if (mode === 'import-vhd') {
        args.push('--vhd');
      }
      await run('wsl.exe', args, 600000);
    } else if (mode === 'import-vhd-inplace') {
      assertFile(
        payload.file,
        ['.vhdx', '.vhd'],
        'Choose a VHDX file to import.',
      );
      await run('wsl.exe', ['--import-in-place', name, payload.file], 600000);
    } else {
      throw new Error('Choose how to add this distro.');
    }
  } finally {
    mutating.delete(name);
  }

  const after = await listDistros();
  if (!after.distros.some((distro) => distro.name === name)) {
    throw new Error(`${name} was not added.`);
  }
  return { ok: true, name };
}

async function addDistro(payload = {}) {
  return withWslLock(() => addDistroNow(payload));
}

async function exportDistroNow(payload = {}) {
  const name = String(payload.name || '').trim();
  const file = String(payload.file || '').trim();
  await requireDistro(name);
  if (!file || !/^[A-Za-z]:\\/.test(file)) {
    throw new Error('Choose a Windows file for the export.');
  }
  const lower = file.toLowerCase();
  const format =
    lower.endsWith('.vhdx') || lower.endsWith('.vhd')
      ? 'vhd'
      : lower.endsWith('.tar.gz') || lower.endsWith('.gz')
        ? 'tar.gz'
        : lower.endsWith('.tar.xz') || lower.endsWith('.xz')
          ? 'tar.xz'
          : 'tar';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  mutating.add(name);
  try {
    await waitForInspects(name);
    await run('wsl.exe', ['--export', name, file, '--format', format], 600000);
  } finally {
    mutating.delete(name);
  }
  if (!fs.existsSync(file)) {
    throw new Error(`${name} was not exported.`);
  }
  return { ok: true, file };
}

async function exportDistro(payload = {}) {
  return withWslLock(() => exportDistroNow(payload));
}

async function moveDistroNow(payload = {}) {
  const name = String(payload.name || '').trim();
  const distro = await requireDistro(name);
  if (distro.isSystem) {
    throw new Error('System distros stay where WSL installed them.');
  }
  assertEmptyLocation(payload.location);
  fs.mkdirSync(payload.location, { recursive: true });
  mutating.add(name);
  try {
    await waitForInspects(name);
    await run('wsl.exe', ['--terminate', name]).catch(() => {});
    await run(
      'wsl.exe',
      ['--manage', name, '--move', payload.location],
      600000,
    );
  } finally {
    mutating.delete(name);
  }
  return { ok: true, name, location: payload.location };
}

async function moveDistro(payload = {}) {
  return withWslLock(() => moveDistroNow(payload));
}

module.exports = {
  addDistro,
  canOpenTerminal,
  exportDistro,
  getLiveStatus,
  getStatus,
  inspectNamed,
  listOnlineDistros,
  moveDistro,
  runAction,
};
