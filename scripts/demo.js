'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline/promises');
const { spawn, spawnSync } = require('node:child_process');

const REPOSITORY_ROOT = path.resolve(__dirname, '..');
const FIREBASE_PROJECT_ID = 'rollcall-2669b';
const REQUIRED_PORTS = [4400, 9099, 8080, 5001, 8765, 5055, 9449, 8443, 8081];

function expoStartArguments(args) {
  if (args.includes('--expo-tunnel')) throw new Error('Choose HTTPS LAN (--local) or --tailscale.');
  return ['expo', 'start', '--lan', '--port', '8081', '--go', '--clear'];
}

async function selectNetworkMode(args, interactive, ask) {
  const modes = args.filter((arg) => arg === '--local' || arg === '--tailscale');
  if (modes.length > 1) throw new Error('Choose either --local or --tailscale.');
  if (modes.length) return modes[0].slice(2);
  if (!interactive || args.includes('--check')) return 'local';
  while (true) {
    const answer = String(await ask('Connection: [1] HTTPS LAN (default), [2] Tailscale: ')).trim().toLowerCase();
    if (['', '1', 'local', 'lan'].includes(answer)) return 'local';
    if (['2', 'tailscale'].includes(answer)) return 'tailscale';
    console.log('Choose 1 for HTTPS LAN or 2 for Tailscale.');
  }
}

function tailscaleConnection(status) {
  if (status.BackendState !== 'Running') throw new Error('Connect and sign in to Tailscale on this laptop, then retry.');
  const address = (status.TailscaleIPs || []).find((ip) => net.isIPv4(ip));
  const hostname = String(status.Self?.DNSName || '').replace(/\.$/, '');
  if (!address || !/^[a-z0-9.-]+\.ts\.net$/i.test(hostname)) {
    throw new Error('Tailscale needs an IPv4 address and a MagicDNS .ts.net hostname.');
  }
  return { lanAddress: address, recognitionUrl: `https://${hostname}` };
}

function configureTailscale(config, run = commandResult) {
  const windowsPath = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe');
  const command = process.platform === 'win32' && fs.existsSync(windowsPath) ? windowsPath : 'tailscale';
  function json(args) {
    const result = run(command, args);
    if (result.error || result.status !== 0) throw new Error('Tailscale is unavailable. Install it, connect, and retry.');
    try { return JSON.parse(result.stdout); }
    catch { throw new Error('Could not read Tailscale status. Update Tailscale and retry.'); }
  }
  const connection = tailscaleConnection(json(['status', '--json']));
  const serve = json(['serve', 'status', '--json']);
  if (serve && Object.keys(serve).length) {
    throw new Error('Tailscale Serve already has a configuration. Stop that service before this demo; it will not be overwritten.');
  }
  return { ...config, ...connection, networkMode: 'tailscale', tailscaleCommand: command };
}

function parseEnvironmentFile(contents) {
  return String(contents || '')
    .split(/\r?\n/)
    .reduce(function (values, line) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return values;
      const separator = trimmed.indexOf('=');
      if (separator < 1) return values;
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (
        value.length >= 2 &&
        ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'")))
      ) {
        value = value.slice(1, -1);
      }
      values[key] = value;
      return values;
    }, {});
}

function isPrivateLanAddress(address) {
  if (/^10\./.test(address) || /^192\.168\./.test(address)) return true;
  const match = /^172\.(\d+)\./.exec(address);
  return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
}

function detectLanAddress(interfaces = os.networkInterfaces()) {
  const candidates = [];
  Object.entries(interfaces).forEach(function ([name, addresses]) {
    if (/vethernet|hyper-v|wsl|docker|virtual|vmware|vbox|tailscale|vpn|tunnel|loopback|^br-|^virbr|^veth|^tun|^tap/i.test(name)) return;
    (addresses || []).forEach(function (entry) {
      if (entry && entry.family === 'IPv4' && !entry.internal && isPrivateLanAddress(entry.address)) {
        candidates.push({ address: entry.address, priority: /wi-?fi|wireless|^wlan|^wl/i.test(name) ? 0 : 1 });
      }
    });
  });
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address || null;
}

function loadDemoConfiguration(environment = process.env) {
  const filePath = path.join(REPOSITORY_ROOT, '.env.demo');
  const fileValues = fs.existsSync(filePath)
    ? parseEnvironmentFile(fs.readFileSync(filePath, 'utf8'))
    : {};
  const values = { ...fileValues, ...environment };
  const home = os.homedir();
  const localAppData = values.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const windows = process.platform === 'win32';
  const dataRoot = windows
    ? path.join(localAppData, 'FaceRoll')
    : path.join(home, '.local', 'share', 'faceroll');
  const tlsRoot = windows
    ? path.join(localAppData, 'FaceRoll', 'tls')
    : path.join(home, '.local', 'share', 'faceroll-tls');
  const python = values.FACEROLL_PYTHON || (windows
    ? path.join(REPOSITORY_ROOT, 'FaceRoll-System', 'recognition', '.venv', 'Scripts', 'python.exe')
    : path.join(REPOSITORY_ROOT, 'FaceRoll-System', 'recognition', '.venv', 'bin', 'python'));
  const hostOverride = String(values.FACEROLL_DEMO_HOST || '').trim();
  const lanAddress = hostOverride && hostOverride !== 'auto' ? hostOverride : detectLanAddress();

  return {
    lanAddress,
    python,
    tlsCert: values.FACEROLL_TLS_CERT || path.join(tlsRoot, 'faceroll-server.pem'),
    tlsKey: values.FACEROLL_TLS_KEY || path.join(tlsRoot, 'faceroll-server.key'),
    tlsCa: values.FACEROLL_TLS_CA || null,
    enrollmentDirectory:
      values.FACEROLL_ENROLLMENT_DIR || path.join(dataRoot, 'enrollments'),
    embeddingKeyFile:
      values.FACEROLL_EMBEDDING_KEY_FILE || path.join(dataRoot, 'embedding-storage.key'),
    deepfaceHome:
      values.FACEROLL_DEEPFACE_HOME ||
      (windows
        ? path.join(localAppData, 'FaceRoll', 'model-cache')
        : path.join(home, '.local', 'share', 'faceroll-deepface')),
    emulatorDataDirectory:
      values.FACEROLL_EMULATOR_DATA_DIR || path.join(dataRoot, 'firebase-emulator-data'),
    requestLogging: ['1', 'true', 'yes', 'on'].includes(
      String(values.FACEROLL_REQUEST_LOGGING || '').trim().toLowerCase()
    ),
    locationDiagnostics: values.FACEROLL_LOCATION_DIAGNOSTICS === '1',
  };
}

function ensureEmbeddingKey(keyFile) {
  const resolved = path.resolve(keyFile);
  fs.mkdirSync(path.dirname(resolved), { recursive: true, mode: 0o700 });
  if (!fs.existsSync(resolved)) {
    fs.writeFileSync(resolved, crypto.randomBytes(32).toString('base64url') + '\n', {
      encoding: 'ascii',
      mode: 0o600,
      flag: 'wx',
    });
  }
  const encoded = fs.readFileSync(resolved, 'ascii').trim();
  let decoded;
  try { decoded = Buffer.from(encoded, 'base64url'); } catch { decoded = Buffer.alloc(0); }
  if (decoded.length !== 32 || decoded.toString('base64url') !== encoded) {
    throw new Error('FaceRoll embedding key file must contain one base64url-encoded 32-byte key.');
  }
  if (process.platform !== 'win32') fs.chmodSync(resolved, 0o600);
  return resolved;
}

function executable(name) {
  return process.platform === 'win32' ? `${name}.cmd` : name;
}

function resolveCommand(command, args, environment = process.env) {
  // Windows npm shims cannot be spawned directly. Run their JavaScript entry
  // points with Node so paths and arguments never pass through a shell.
  const entryPoints = {
    'firebase.cmd': ['firebase-tools', 'lib', 'bin', 'firebase.js'],
    'npx.cmd': ['npm', 'bin', 'npx-cli.js'],
  };
  const entryPoint = entryPoints[command];
  if (process.platform !== 'win32' || !entryPoint) return { command, args };
  const pathKey = Object.keys(environment).find((key) => key.toLowerCase() === 'path');
  const directories = [
    REPOSITORY_ROOT,
    path.dirname(process.execPath),
    ...(environment[pathKey] || '').split(path.delimiter),
  ];
  for (const directory of directories.filter(Boolean)) {
    const entry = path.join(directory.replace(/^"|"$/g, ''), 'node_modules', ...entryPoint);
    if (fs.existsSync(entry)) return { command: process.execPath, args: [entry, ...args] };
  }
  throw new Error(`Cannot find ${command}. Install ${entryPoint[0]} and reopen PowerShell.`);
}

function commandResult(command, args, options = {}) {
  const invocation = resolveCommand(command, args, options.env);
  return spawnSync(invocation.command, invocation.args, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    timeout: 15000,
    ...options,
  });
}

function assertCommand(command, args, label, options) {
  const result = commandResult(command, args, options);
  if (result.error || result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error || '').trim();
    throw new Error(`${label} is unavailable.${detail ? `\n${detail}` : ''}`);
  }
}

function certificateSupportsHost(certificatePath, host) {
  const certificate = new crypto.X509Certificate(fs.readFileSync(certificatePath));
  if (Date.parse(certificate.validTo) <= Date.now() + 86400000 || Date.parse(certificate.validFrom) > Date.now()) return false;
  return Boolean(net.isIP(host) ? certificate.checkIP(host) : certificate.checkHost(host, { subject: 'never' }));
}

function isPortOpen(port) {
  return new Promise(function (resolve) {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(400);
    socket.once('connect', function () {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', function () {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', function () {
      resolve(false);
    });
  });
}

async function waitForUrl(url, timeoutMs = 60000, verifyCertificate = false, ca) {
  const deadline = Date.now() + timeoutMs;
  const transport = url.startsWith('https:') ? https : http;
  while (Date.now() < deadline) {
    const available = await new Promise(function (resolve) {
      const request = transport.get(
        url,
        { rejectUnauthorized: verifyCertificate, ca, timeout: 1500 },
        function (response) {
          response.resume();
          resolve(response.statusCode >= 200 && response.statusCode < 400);
        }
      );
      request.once('timeout', function () {
        request.destroy();
        resolve(false);
      });
      request.once('error', function () {
        resolve(false);
      });
    });
    if (available) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForHttpsEndpoint(url, timeoutMs = 60000, ca) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ready = await new Promise(resolve => {
      const request = https.get(url, { timeout: 1500, rejectUnauthorized: true, ca }, response => {
        response.resume(); resolve(response.statusCode < 500);
      });
      request.on('timeout', () => request.destroy());
      request.on('error', () => resolve(false));
    });
    if (ready) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`A trusted HTTPS endpoint did not become ready: ${url}`);
}

function readJson(url) {
  return new Promise(function (resolve, reject) {
    const request = http.get(url, { timeout: 3000 }, function (response) {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', function () {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.once('timeout', function () {
      request.destroy(new Error(`Timed out reading ${url}`));
    });
    request.once('error', reject);
  });
}

function ensureDemoCertificate(config, run = commandResult, supports = certificateSupportsHost) {
  if (config.networkMode === 'tailscale') return;
  if (!net.isIPv4(config.lanAddress)) throw new Error('FACEROLL_DEMO_HOST must be an IPv4 address or auto.');
  const usable = (cert, key) => {
    try { return fs.existsSync(key) && [config.lanAddress, 'localhost', '127.0.0.1'].every(host => supports(cert, host)); } catch { return false; }
  };
  if (usable(config.tlsCert, config.tlsKey)) return;
  const directory = path.dirname(config.tlsCert);
  const cert = path.join(directory, `faceroll-auto-${config.lanAddress}.pem`);
  const key = path.join(directory, `faceroll-auto-${config.lanAddress}.key`);
  if (!usable(cert, key)) {
    const caResult = run('mkcert', ['-CAROOT']);
    if (caResult.error || caResult.status !== 0) throw new Error('Install mkcert to refresh the demo certificate automatically.');
    const caRoot = String(caResult.stdout).trim();
    if (!fs.existsSync(path.join(caRoot, 'rootCA.pem')) || !fs.existsSync(path.join(caRoot, 'rootCA-key.pem'))) {
      throw new Error('The existing mkcert authority is missing. Complete the one-time mkcert setup before starting the demo.');
    }
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const staging = fs.mkdtempSync(path.join(directory, '.faceroll-cert-'));
    const stagedCert = path.join(staging, 'server.pem'), stagedKey = path.join(staging, 'server.key');
    try {
      const result = run('mkcert', ['-cert-file', stagedCert, '-key-file', stagedKey,
        config.lanAddress, 'localhost', '127.0.0.1', '::1']);
      if (result.error || result.status !== 0 || !usable(stagedCert, stagedKey)) {
        throw new Error('mkcert could not generate a valid demo certificate. The existing certificate was preserved.');
      }
      fs.chmodSync(stagedKey, 0o600);
      fs.renameSync(stagedCert, cert);
      fs.renameSync(stagedKey, key);
    } finally {
      for (const file of [stagedCert, stagedKey]) if (fs.existsSync(file)) fs.unlinkSync(file);
      fs.rmdirSync(staging);
    }
    console.log(`Updated demo TLS certificate for ${config.lanAddress}.`);
  }
  config.tlsCert = cert;
  config.tlsKey = key;
}

function ensureLanTrust(config, run = commandResult) {
  if (config.networkMode === 'tailscale') return;
  if (!config.tlsCa) {
    const result = run('mkcert', ['-CAROOT']);
    if (result.error || result.status !== 0) throw new Error('Set FACEROLL_TLS_CA to the trusted LAN CA certificate, or install and configure mkcert.');
    config.tlsCa = path.join(String(result.stdout).trim(), 'rootCA.pem');
  }
  if (!fs.existsSync(config.tlsCa)) throw new Error('The LAN CA certificate is missing. Set FACEROLL_TLS_CA to rootCA.pem.');
  const ca = new crypto.X509Certificate(fs.readFileSync(config.tlsCa));
  const leaf = new crypto.X509Certificate(fs.readFileSync(config.tlsCert));
  if (!ca.ca || Date.parse(ca.validFrom) > Date.now() || Date.parse(ca.validTo) <= Date.now() ||
      !leaf.checkIssued(ca) || !leaf.verify(ca.publicKey)) {
    throw new Error('The LAN certificate must be signed by the configured, unexpired local CA.');
  }
  // Validate the certificate/key pair before starting any demo services.
  require('node:tls').createSecureContext({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) });
}

function lanExpoUrl(host) {
  return `exps://${host}:8081`;
}

function printLanExpoQr(host) {
  // Reuse the QR renderer bundled with the installed Expo SDK. Expo's default
  // native QR still uses exp://, even when Metro itself is serving HTTPS.
  const cli = require.resolve('@expo/cli/package.json', { paths: [path.dirname(require.resolve('expo/package.json'))] });
  const { printQRCode } = require(path.join(path.dirname(cli), 'build/src/utils/qr.js'));
  const url = lanExpoUrl(host);
  console.log('\nScan this HTTPS LAN QR code in Expo Go:');
  printQRCode(url).print();
  console.log(`Secure Expo Go URL: ${url}`);
}

async function waitForEmulators(url, timeoutMs = 90000, pollMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const status = await readJson(url);
      if (['hosting', 'auth', 'firestore', 'ui'].every((name) =>
        Number.isInteger(status[name]?.port) && status[name].port > 0 && status[name].port <= 65535
      )) return status;
    } catch {
      // The hub can be reachable before it has registered every emulator.
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  throw new Error('Timed out waiting for Firebase Hosting, Auth, Firestore, and UI to register.');
}

async function validateConfiguration(config, checkPorts) {
  if (!config.lanAddress) {
    throw new Error(
      'No private Wi-Fi address was detected. Set FACEROLL_DEMO_HOST in .env.demo.'
    );
  }
  ensureDemoCertificate(config);
  [config.python, config.tlsCert, config.tlsKey].forEach(function (requiredPath) {
    if (!fs.existsSync(requiredPath)) throw new Error(`Required file not found: ${requiredPath}`);
  });
  ensureLanTrust(config);
  if (config.networkMode !== 'tailscale' && !certificateSupportsHost(config.tlsCert, config.lanAddress)) {
    throw new Error(
      `The TLS certificate does not include ${config.lanAddress}. Regenerate the demo certificate for this Wi-Fi address or set FACEROLL_DEMO_HOST correctly.`
    );
  }

  assertCommand(executable('firebase'), ['--version'], 'Firebase CLI', { timeout: 60000 });
  assertCommand(executable('npx'), ['expo', '--version'], 'Expo CLI');
  assertCommand('docker', ['info'], 'Docker');
  assertCommand(
    config.python,
    ['-c', 'import cv2, firebase_admin, flask, faceroll_recognition; from deepface import DeepFace'],
    'FaceRoll Python environment',
    // TensorFlow's first import on a fresh Windows installation can take minutes.
    { cwd: path.join(REPOSITORY_ROOT, 'FaceRoll-System', 'recognition'), timeout: 300000 }
  );

  if (checkPorts) {
    const occupied = [];
    for (const port of REQUIRED_PORTS) {
      if (await isPortOpen(port)) occupied.push(port);
    }
    if (occupied.length) {
      throw new Error(
        `Demo ports are already in use: ${occupied.join(', ')}. Stop the existing Firebase, bridge, recognition API, and Expo processes, then retry.`
      );
    }
  }
}

function dashboardOrigins(host, port, configured = '') {
  return [...new Set([
    ...String(configured).split(',').map(origin => origin.trim()).filter(Boolean),
    `http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://${host}:${port}`,
  ])].join(',');
}

function createDemoEnvironment(config) {
  const environment = { ...process.env };
  delete environment.GOOGLE_APPLICATION_CREDENTIALS;
  return {
    ...environment,
    FACEROLL_DEMO_MODE: '1',
    FACEROLL_FIREBASE_MODE: 'emulator',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    GCLOUD_PROJECT: FIREBASE_PROJECT_ID,
    FIREBASE_PROJECT_ID,
    FACEROLL_API_HOST: config.networkMode === 'tailscale' ? '127.0.0.1' : config.lanAddress,
    FACEROLL_API_PORT: '5055',
    FACEROLL_TLS_CERT: config.tlsCert,
    FACEROLL_TLS_KEY: config.tlsKey,
    FACEROLL_HTTPS_HOST: config.lanAddress,
    FACEROLL_EXPO_TLS: config.networkMode === 'tailscale' ? '' : '1',
    EXPO_PACKAGER_PROXY_URL: config.networkMode === 'tailscale' ? '' : `https://${config.lanAddress}:8081`,
    EXPO_NO_QR_CODE: config.networkMode === 'tailscale' ? '0' : '1',
    // Native Node/Expo requests must validate the local CA too. No trust bypass.
    ...(config.networkMode !== 'tailscale' && config.tlsCa ? { NODE_EXTRA_CA_CERTS: config.tlsCa } : {}),
    FACEROLL_REQUEST_LOGGING: config.requestLogging ? '1' : '0',
    FACEROLL_LOCATION_DIAGNOSTICS: config.locationDiagnostics ? '1' : '0',
    FIREBASE_CLI_DISABLE_UPDATE_CHECK: '1',
    NO_UPDATE_NOTIFIER: '1',
    FACEROLL_ENROLLMENT_DIR: config.enrollmentDirectory,
    FACEROLL_EMBEDDING_KEY_FILE: config.embeddingKeyFile,
    FACEROLL_DEEPFACE_HOME: config.deepfaceHome,
    DEEPFACE_HOME: config.deepfaceHome,
    EXPO_PUBLIC_RECOGNITION_API_URL: config.recognitionUrl || `https://${config.lanAddress}:5055`,
    REACT_NATIVE_PACKAGER_HOSTNAME: config.lanAddress,
    EXPO_PUBLIC_FIREBASE_MODE: 'emulator',
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: `https://${config.recognitionUrl ? new URL(config.recognitionUrl).hostname : config.lanAddress}:9449`,
    EXPO_PUBLIC_FIRESTORE_EMULATOR_URL: `https://${config.recognitionUrl ? new URL(config.recognitionUrl).hostname : config.lanAddress}:8443`,
    EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: '',
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT: '',
    EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT: '',
  };
}

function startChild(children, name, command, args, options) {
  console.log(`\nStarting ${name}...`);
  const invocation = resolveCommand(command, args, options?.env);
  const child = spawn(invocation.command, invocation.args, {
    stdio: 'inherit',
    detached: process.platform !== 'win32',
    ...options,
  });
  child.demoName = name;
  children.push(child);
  return child;
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(function (resolve) {
    const timer = setTimeout(resolve, timeoutMs);
    child.once('exit', function () {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    if (child.demoName === 'Firebase emulators') child.kill('SIGINT');
    else process.kill(-child.pid, 'SIGINT');
  } catch {
    return;
  }
  await waitForExit(child, child.demoName === 'Firebase emulators' ? 30000 : 8000);
  if (child.exitCode === null && child.signalCode === null) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      return;
    }
  }
}

async function runDemo() {
  const commandArguments = process.argv.slice(2);
  if (commandArguments.includes('--expo-tunnel')) {
    throw new Error('Choose HTTPS LAN (--local) or --tailscale; the public Expo tunnel is not used by this launcher.');
  }
  const checkOnly = process.argv.includes('--check');
  let prompt;
  let mode;
  try {
    mode = await selectNetworkMode(commandArguments, Boolean(process.stdin.isTTY), (question) => {
      prompt ||= readline.createInterface({ input: process.stdin, output: process.stdout });
      return prompt.question(question);
    });
  } finally { prompt?.close(); }
  let config = { ...loadDemoConfiguration(), networkMode: mode };
  if (mode === 'tailscale') config = configureTailscale(config);
  await validateConfiguration(config, !checkOnly);

  console.log(`FaceRoll demo configuration is valid for ${config.lanAddress}.`);
  if (checkOnly) return;

  const dashboardDirectory = path.join(
    REPOSITORY_ROOT,
    'FaceRoll-System',
    'Instructor-Dashboard'
  );
  const recognitionDirectory = path.join(REPOSITORY_ROOT, 'FaceRoll-System', 'recognition');
  fs.mkdirSync(config.emulatorDataDirectory, { recursive: true, mode: 0o700 });
  fs.mkdirSync(config.enrollmentDirectory, { recursive: true, mode: 0o700 });
  fs.mkdirSync(config.deepfaceHome, { recursive: true, mode: 0o700 });
  config.embeddingKeyFile = ensureEmbeddingKey(config.embeddingKeyFile);

  const environment = createDemoEnvironment(config);
  const build = commandResult(
    process.execPath,
    ['scripts/generate-runtime-config.js'],
    { cwd: dashboardDirectory, stdio: 'inherit', env: environment }
  );
  if (build.status !== 0) throw new Error('Dashboard runtime configuration failed.');

  const children = [];
  let stopping = false;

  async function shutdown(exitCode) {
    if (stopping) return;
    stopping = true;
    console.log('\nStopping FaceRoll demo...');
    if (await isPortOpen(4400)) {
      const exported = commandResult(
        executable('firebase'),
        [
          'emulators:export',
          config.emulatorDataDirectory,
          '--force',
          '--project',
          FIREBASE_PROJECT_ID,
        ],
        { cwd: dashboardDirectory, stdio: 'inherit', timeout: 120000 }
      );
      if (exported.status !== 0) {
        console.warn('Firebase data export did not complete; the emulator will retry during shutdown.');
      }
    }
    for (const child of [...children].reverse()) await stopChild(child);
    console.log('FaceRoll demo stopped. Emulator data was preserved.');
    process.exit(exitCode);
  }

  process.once('SIGINT', () => shutdown(0));
  process.once('SIGTERM', () => shutdown(0));

  try {
    const firebaseArguments = [
      'emulators:start',
      '--project',
      FIREBASE_PROJECT_ID,
      `--export-on-exit=${config.emulatorDataDirectory}`,
    ];
    if (fs.existsSync(path.join(config.emulatorDataDirectory, 'firebase-export-metadata.json'))) {
      firebaseArguments.push(`--import=${config.emulatorDataDirectory}`);
    }
    startChild(children, 'Firebase emulators', executable('firebase'), firebaseArguments, {
      cwd: dashboardDirectory,
      env: environment,
    });
    const emulatorStatus = await waitForEmulators('http://127.0.0.1:4400/emulators');
    const hostingPort = emulatorStatus.hosting.port;
    environment.FACEROLL_DASHBOARD_ORIGINS = dashboardOrigins(
      config.lanAddress, hostingPort, environment.FACEROLL_DASHBOARD_ORIGINS
    );
    await waitForUrl(`http://127.0.0.1:${hostingPort}`);

    startChild(
      children,
      'mobile recognition API',
      config.python,
      ['-m', 'faceroll_recognition.mobile_api'],
      { cwd: recognitionDirectory, env: environment }
    );
    const lanCa = mode === 'local' ? fs.readFileSync(config.tlsCa) : undefined;
    await waitForUrl(mode === 'local' ? `https://${config.lanAddress}:5055/health` : 'https://127.0.0.1:5055/health', 180000, mode === 'local', lanCa);

    if (mode === 'tailscale') {
      console.log('Starting private Tailscale HTTPS. If prompted, open the setup link to enable HTTPS.');
      const serve = startChild(children, 'Tailscale Serve', config.tailscaleCommand,
        ['serve', '--https=443', 'https+insecure://127.0.0.1:5055'], { env: environment });
      serve.once('error', (error) => { console.error(error.message); shutdown(1); });
      serve.once('exit', () => { if (!stopping) shutdown(1); });
      await waitForUrl(config.recognitionUrl + '/health', 180000, true);
      for (const [port, target] of [[9449, 9099], [8443, 8080]]) {
        const service = startChild(children, `Tailscale Firebase HTTPS ${port}`, config.tailscaleCommand,
          ['serve', `--https=${port}`, `http://127.0.0.1:${target}`], { env: environment });
        service.once('error', () => shutdown(1));
        service.once('exit', () => { if (!stopping) shutdown(1); });
        await waitForHttpsEndpoint(`https://${new URL(config.recognitionUrl).hostname}:${port}`);
      }
    } else {
      const gateway = startChild(children, 'LAN Firebase HTTPS', process.execPath,
        ['scripts/emulator-https.js'], { cwd: REPOSITORY_ROOT, env: environment });
      gateway.once('error', () => shutdown(1));
      gateway.once('exit', () => { if (!stopping) shutdown(1); });
      for (const port of [9449, 8443]) await waitForHttpsEndpoint(`https://${config.lanAddress}:${port}`, 60000, lanCa);
    }

    startChild(
      children,
      'dashboard bridge',
      config.python,
      ['windows/bridge_server.py'],
      { cwd: recognitionDirectory, env: environment }
    );
    await waitForUrl('http://127.0.0.1:8765/health', 30000);

    console.log('\nFaceRoll Demo Ready');
    console.log(`Dashboard:        http://127.0.0.1:${hostingPort}`);
    console.log(`Firebase UI:      http://127.0.0.1:${emulatorStatus.ui.port}`);
    console.log(`Connection:       ${mode} (${config.lanAddress})`);
    console.log(`Expo connection:  ${mode === 'local' ? 'HTTPS LAN' : 'encrypted tailnet'}`);
    console.log(`Recognition API:  ${environment.EXPO_PUBLIC_RECOGNITION_API_URL}`);
    if (mode === 'tailscale') {
      const requiredPorts = commandArguments.includes('--expo-tunnel')
        ? 'TCP 443, 9449 and 8443'
        : 'TCP 443, 9449, 8443 and the Expo port';
      console.log(`Keep Tailscale connected on the phone. Allow phone access to ${requiredPorts} through Windows Firewall.`);
    } else {
      console.log('Trust the LAN CA on your phone. Allow TCP 5055, 9449, 8443 and 8081 through Windows Firewall.');
    }
    console.log('Bridge:           http://127.0.0.1:8765');
    console.log('Firebase mode:    local emulators only');
    console.log('\nScan the Expo QR code below. Press Ctrl+C once to stop everything.\n');

    const expo = startChild(
      children,
      'Expo',
      executable('npx'),
      expoStartArguments(commandArguments),
      { cwd: REPOSITORY_ROOT, env: environment }
    );
    expo.once('exit', (code) => {
      if (!stopping) shutdown(code || 0);
    });
    expo.once('error', () => shutdown(1));
    if (mode === 'local') {
      await waitForUrl(`https://${config.lanAddress}:8081/status`, 120000, true, lanCa);
      printLanExpoQr(config.lanAddress);
      console.log('Use the secure QR above; the Expo CLI may also display a legacy exp:// address.');
    }
  } catch (error) {
    console.error(`\nFaceRoll demo failed: ${error.message}`);
    await shutdown(1);
  }
}

if (require.main === module) {
  runDemo().catch(function (error) {
    console.error(`FaceRoll demo failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = {
  expoStartArguments,
  selectNetworkMode,
  tailscaleConnection,
  configureTailscale,
  ensureDemoCertificate,
  ensureLanTrust,
  lanExpoUrl,
  ensureEmbeddingKey,
  createDemoEnvironment,
  dashboardOrigins,
  detectLanAddress,
  isPrivateLanAddress,
  loadDemoConfiguration,
  parseEnvironmentFile,
  resolveCommand,
  waitForEmulators,
};
