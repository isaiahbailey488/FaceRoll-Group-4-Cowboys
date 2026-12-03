'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const http = require('node:http');
const {
  expoStartArguments,
  selectNetworkMode,
  tailscaleConnection,
  configureTailscale,
  ensureDemoCertificate,
  lanExpoUrl,
  ensureEmbeddingKey,
  createDemoEnvironment,
  dashboardOrigins,
  detectLanAddress,
  isPrivateLanAddress,
  parseEnvironmentFile,
  loadDemoConfiguration,
  resolveCommand,
  waitForEmulators,
} = require('./demo.js');

test('demo pins the Expo Go port and rejects the public tunnel', function () {
  assert.deepEqual(expoStartArguments([]), ['expo', 'start', '--lan', '--port', '8081', '--go', '--clear']);
  assert.throws(() => expoStartArguments(['--expo-tunnel']), /HTTPS LAN/);
});

test('the public Expo tunnel is rejected before starting services', () => {
  const tunnel = spawnSync(process.execPath, [path.join(__dirname, 'demo.js'), '--expo-tunnel', '--check'], { encoding: 'utf8', windowsHide: true });
  assert.equal(tunnel.status, 1);
  assert.match(tunnel.stderr, /Choose HTTPS LAN/);
});

test('invitation API trusts the actual dashboard port on loopback and its selected network', () => {
  const origins = dashboardOrigins('192.168.1.71', 5002, 'https://dashboard.example,http://localhost:5002').split(',');
  assert.deepEqual(origins, ['https://dashboard.example', 'http://localhost:5002',
    'http://127.0.0.1:5002', 'http://192.168.1.71:5002']);
  assert.ok(!origins.includes('http://192.168.1.71:5001'));
  assert.ok(!origins.includes('http://192.168.1.72:5002'));
  assert.ok(dashboardOrigins('100.100.1.2', 5003).split(',').includes('http://100.100.1.2:5003'));
});

test('network prompt defaults to HTTPS LAN and flags bypass prompting', async () => {
  assert.equal(await selectNetworkMode([], true, async () => ''), 'local');
  assert.equal(await selectNetworkMode([], true, async () => '1'), 'local');
  assert.equal(await selectNetworkMode([], true, async () => '2'), 'tailscale');
  const noPrompt = () => { throw new Error('Unexpected prompt'); };
  assert.equal(await selectNetworkMode(['--local'], false, noPrompt), 'local');
  assert.equal(await selectNetworkMode(['--tailscale'], false, noPrompt), 'tailscale');
  assert.equal(await selectNetworkMode(['--check'], true, noPrompt), 'local');
  assert.equal(await selectNetworkMode([], false, noPrompt), 'local');
  await assert.rejects(selectNetworkMode(['--local', '--tailscale'], true, noPrompt), /either/);
});

const tailStatus = { BackendState: 'Running', TailscaleIPs: ['100.100.1.2'], Self: { DNSName: 'demo.tail123.ts.net.' } };

test('Wi-Fi wins over Hyper-V, WSL, VPN and Ethernet; virtual-only networks fail detection', () => {
  const entry = address => [{family:'IPv4',internal:false,address}];
  const virtual = {'vEthernet (Default Switch)':entry('172.22.160.1'), 'vEthernet (WSL)':entry('172.25.192.1'), 'VPN':entry('10.0.0.2')};
  assert.equal(detectLanAddress({...virtual, Ethernet:entry('10.1.1.2'), 'Wi-Fi':entry('192.168.1.71')}), '192.168.1.71');
  assert.equal(detectLanAddress(virtual), null);
  assert.equal(detectLanAddress({Ethernet:entry('10.1.1.2')}), '10.1.1.2');
});

test('certificate refresh caches each IP, preserves original files, and handles generation failures', () => {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'faceroll-tls-test-'));
  try {
    for(const file of ['rootCA.pem','rootCA-key.pem','original.pem','original.key']) fs.writeFileSync(path.join(directory,file),'original');
    const config=()=>({lanAddress:'192.168.1.71',tlsCert:path.join(directory,'original.pem'),tlsKey:path.join(directory,'original.key')});
    const supports=(file,host)=>['localhost','127.0.0.1'].includes(host) || fs.readFileSync(file,'utf8')===host;
    let generated=0;
    const run=(_command,args)=>{
      if(args[0]==='-CAROOT') return {status:0,stdout:directory};
      generated++;fs.writeFileSync(args[1],args[4]);fs.writeFileSync(args[3],'key');return {status:0};
    };
    const first=config();ensureDemoCertificate(first,run,supports);
    assert.equal(generated,1);assert.match(first.tlsCert,/faceroll-auto-192\.168\.1\.71/);
    ensureDemoCertificate(config(),run,supports);assert.equal(generated,1);
    assert.equal(fs.readFileSync(path.join(directory,'original.pem'),'utf8'),'original');
    const changed={...config(),lanAddress:'192.168.1.72'};ensureDemoCertificate(changed,run,supports);assert.equal(generated,2);
    assert.throws(()=>ensureDemoCertificate({...config(),lanAddress:'192.168.1.73'},(_c,args)=>args[0]==='-CAROOT'?{status:0,stdout:directory}:{status:1},supports),/preserved/);
    assert.ok(!fs.readdirSync(directory).some(name=>name.startsWith('.faceroll-cert-')));
    ensureDemoCertificate({...config(),networkMode:'tailscale'},()=>{throw Error('Unexpected mkcert');},supports);
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
test('Tailscale uses detected addresses and rejects disconnected clients or existing Serve config', () => {
  assert.throws(() => tailscaleConnection({ BackendState: 'Stopped' }), /Connect/);
  assert.throws(() => tailscaleConnection({ ...tailStatus, Self: {} }), /MagicDNS/);
  const runner = (command, args) => ({ status: 0, stdout: JSON.stringify(args[0] === 'status' ? tailStatus : {}) });
  const config = configureTailscale({ lanAddress: '192.168.1.5' }, runner);
  const env = createDemoEnvironment(config);
  assert.equal(env.EXPO_PUBLIC_RECOGNITION_API_URL, 'https://demo.tail123.ts.net');
  assert.equal(env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST, '');
  assert.equal(env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL, 'https://demo.tail123.ts.net:9449');
  assert.equal(env.EXPO_PUBLIC_FIRESTORE_EMULATOR_URL, 'https://demo.tail123.ts.net:8443');
  assert.equal(env.REACT_NATIVE_PACKAGER_HOSTNAME, '100.100.1.2');
  assert.equal(env.FACEROLL_API_HOST, '127.0.0.1');
  assert.equal(env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(env.FACEROLL_EXPO_TLS, '');
  assert.equal(env.EXPO_PACKAGER_PROXY_URL, '');
  assert.throws(() => configureTailscale({}, (command, args) => ({ status: 0,
    stdout: JSON.stringify(args[0] === 'status' ? tailStatus : { TCP: { 443: {} } }) })), /not be overwritten/);
});

test('Expo can parse the QR-code setting for both demo network modes', async (t) => {
  const readExpoSetting = `
    const path = require('node:path');
    const { createRequire } = require('node:module');
    const expoRequire = createRequire(require.resolve('expo/package.json'));
    const cliRoot = path.dirname(expoRequire.resolve('@expo/cli/package.json'));
    const { env } = require(path.join(cliRoot, 'build/src/utils/env.js'));
    console.log(env.EXPO_NO_QR_CODE);
  `;
  for (const networkMode of ['local', 'tailscale']) {
    await t.test(networkMode, () => {
      const environment = createDemoEnvironment({
        networkMode,
        lanAddress: '100.100.1.2',
        ...(networkMode === 'tailscale' ? { recognitionUrl: 'https://demo.tail123.ts.net' } : {}),
      });
      const result = spawnSync(process.execPath, ['-e', readExpoSetting], {
        cwd: path.resolve(__dirname, '..'), env: environment,
        encoding: 'utf8', windowsHide: true, timeout: 10000,
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), networkMode === 'tailscale' ? 'false' : 'true');
    });
  }
});

test('waits for Hosting to register and reports its reassigned port', async function () {
  let requests = 0;
  const ready = { hosting: { port: 5002 }, auth: { port: 9099 }, firestore: { port: 8080 }, ui: { port: 4001 } };
  const server = http.createServer((request, response) => {
    requests += 1;
    response.end(JSON.stringify(requests === 1 ? { hub: { port: 4400 } } : ready));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const status = await waitForEmulators(`http://127.0.0.1:${server.address().port}/emulators`, 2000, 1);
    assert.deepEqual(status, ready);
    assert.equal(requests, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('fails instead of guessing a Hosting port when registration never completes', async function () {
  await assert.rejects(waitForEmulators('http://127.0.0.1:1', 0), /Timed out waiting for Firebase/);
});

test('Windows CLI launch preserves paths and arguments without a command shell', {
  skip: process.platform !== 'win32',
}, function () {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'FaceRoll CLI & spaces '));
  try {
    const entry = path.join(directory, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.writeFileSync(entry, 'console.log(JSON.stringify(process.argv.slice(2)))');
    const args = ['emulators:export', 'C:\\demo data\\a & b', '%PATH%', '--force'];
    const invocation = resolveCommand('firebase.cmd', args, { Path: directory });
    const result = spawnSync(invocation.command, invocation.args, { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), args);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('parses the optional demo environment file', function () {
  assert.deepEqual(parseEnvironmentFile('A=one\nB="two words"\n# ignored\n'), {
    A: 'one',
    B: 'two words',
  });
  assert.equal(loadDemoConfiguration({ FACEROLL_LOCATION_DIAGNOSTICS: '1' }).locationDiagnostics, true);
  assert.equal(loadDemoConfiguration({ FACEROLL_LOCATION_DIAGNOSTICS: '0' }).locationDiagnostics, false);
});

test('embedding key generation is stable, private, and validates existing keys', function () {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'faceroll-key-test-'));
  try {
    const keyFile = path.join(directory, 'private', 'embedding-storage.key');
    assert.equal(ensureEmbeddingKey(keyFile), path.resolve(keyFile));
    const first = fs.readFileSync(keyFile, 'ascii');
    assert.equal(Buffer.from(first.trim(), 'base64url').length, 32);
    ensureEmbeddingKey(keyFile);
    assert.equal(fs.readFileSync(keyFile, 'ascii'), first);
    fs.writeFileSync(keyFile, 'invalid');
    assert.throws(() => ensureEmbeddingKey(keyFile), /32-byte key/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('selects a private Wi-Fi address instead of a tunnel address', function () {
  const interfaces = {
    tailscale0: [{ family: 'IPv4', internal: false, address: '100.102.5.82' }],
    eno1: [{ family: 'IPv4', internal: false, address: '192.168.1.223' }],
  };
  assert.equal(detectLanAddress(interfaces), '192.168.1.223');
  assert.equal(isPrivateLanAddress('172.20.4.2'), true);
  assert.equal(isPrivateLanAddress('100.102.5.82'), false);
});

test('demo environment removes cloud credentials and forces every client local', function () {
  const previousCredential = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  process.env.GOOGLE_APPLICATION_CREDENTIALS = '/secret/cloud-key.json';
  try {
    const environment = createDemoEnvironment({
      lanAddress: '192.168.1.223',
      tlsCert: '/tls/server.pem',
      tlsKey: '/tls/server.key',
      tlsCa: '/tls/rootCA.pem',
      enrollmentDirectory: '/data/enrollments',
      embeddingKeyFile: '/keys/embedding-storage.key',
      deepfaceHome: '/data/models',
    });
    assert.equal(environment.GOOGLE_APPLICATION_CREDENTIALS, undefined);
    assert.equal(environment.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
    assert.equal(environment.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
    assert.equal(environment.EXPO_PUBLIC_FIREBASE_MODE, 'emulator');
    assert.equal(environment.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST, '');
    assert.equal(environment.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL, 'https://192.168.1.223:9449');
    assert.equal(environment.EXPO_PUBLIC_FIRESTORE_EMULATOR_URL, 'https://192.168.1.223:8443');
    assert.equal(environment.EXPO_PUBLIC_RECOGNITION_API_URL, 'https://192.168.1.223:5055');
    assert.equal(environment.FACEROLL_API_HOST, '192.168.1.223');
    assert.equal(environment.FACEROLL_HTTPS_HOST, '192.168.1.223');
    assert.equal(environment.FACEROLL_EXPO_TLS, '1');
    assert.equal(environment.EXPO_PACKAGER_PROXY_URL, 'https://192.168.1.223:8081');
    assert.equal(environment.EXPO_NO_QR_CODE, '1');
    assert.equal(environment.NODE_EXTRA_CA_CERTS, '/tls/rootCA.pem');
    assert.equal(lanExpoUrl('192.168.1.223'), 'exps://192.168.1.223:8081');
    assert.equal(environment.FACEROLL_EMBEDDING_KEY_FILE, '/keys/embedding-storage.key');
    assert.equal(environment.FACEROLL_REQUEST_LOGGING, '0');
    assert.equal(environment.FACEROLL_LOCATION_DIAGNOSTICS, '0');
    assert.equal(createDemoEnvironment({
      lanAddress: '192.168.1.223', locationDiagnostics: true,
    }).FACEROLL_LOCATION_DIAGNOSTICS, '1');
    assert.equal(environment.FIREBASE_CLI_DISABLE_UPDATE_CHECK, '1');
    assert.equal(environment.NO_UPDATE_NOTIFIER, '1');
    assert.equal(createDemoEnvironment({
      lanAddress: '192.168.1.223', requestLogging: true,
    }).FACEROLL_REQUEST_LOGGING, '1');
  } finally {
    if (previousCredential === undefined) delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    else process.env.GOOGLE_APPLICATION_CREDENTIALS = previousCredential;
  }
});
