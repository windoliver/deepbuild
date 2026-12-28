import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import net from 'node:net';
import { join } from 'node:path';
import { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { NODE, REPO, childEnv, tail, tempDir, track } from './helpers.mjs';

const dist = (name) => import(pathToFileURL(join(REPO, 'packages', name, 'dist/index.js')).href);
const CLI = join(REPO, 'packages/cli/dist/main.js');
export const SENDER = 't3673/sender';
export const RESOLVER = 't3673/resolver';
export const PROVIDER = 't3673/provider';
const USER = 't3673/user';
const FEED_INTERFACE = 'ext.provider.feed@1';
export const SEND_KEY = 'k3673';
const FEED = { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'], additionalProperties: false };
const YOU = { actor: 'you', scope: 'you' };
const PREVIEW = /\bdeep\.(registerResolver|asks\.create|schedule|send|provide|use)\(/g;

const closers = [];
after(async () => {
  for (const close of closers.splice(0).reverse()) await close();
});

export function within(promise, ms, what) {
  let timer;
  // deadline: only bounds a wait for an event, so a hang fails naming what never came.
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Error(`timed out after ${ms} ms waiting for ${what}`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function tls(dir) {
  const config = join(dir, 'openssl.cnf');
  writeFileSync(config, ['[req]', 'distinguished_name = dn', 'x509_extensions = v3', 'prompt = no', '[dn]', 'CN = localhost', '[v3]', 'subjectAltName = DNS:localhost', 'basicConstraints = critical,CA:TRUE', 'keyUsage = digitalSignature,keyCertSign,keyEncipherment', ''].join('\n'));
  const key = join(dir, 'tls.key');
  const cert = join(dir, 'tls.crt');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-config', config], { stdio: 'ignore' });
  return { key, cert };
}

async function mailServer(dir) {
  const { key, cert } = tls(dir);
  const posts = [];
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    let body = '';
    req.setEncoding('utf8').on('data', (d) => (body += d)).on('end', () => {
      if (req.method === 'POST') posts.push({ path: req.url, body });
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  closers.push(() => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
  return { posts, port: server.address().port, cert };
}

function writePackage(folder, manifest, code, files = {}) {
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  writeFileSync(join(folder, 'index.ts'), code);
  const used = [...new Set([...code.matchAll(PREVIEW)].map((m) => `deep.${m[1]}`))].sort();
  const full = { ...manifest, digest: `d1:${'0'.repeat(64)}`, ...(used.length ? { requires: { preview: used } } : {}) };
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(full, null, 2)}\n`);
  return folder;
}
async function seal(folder) {
  const { packageDigest } = await dist('extension-host');
  const manifest = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8'));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { folder, entry: { id: manifest.id, version: manifest.version, digest: manifest.digest } };
}

const SENDER_CODE = `import { readFileSync } from 'node:fs';

const probe = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));

export default async function (deep: any): Promise<void> {
  await deep.schedule('ext.sender.go', { every: 1000, deadline: 240000, declares: { readings: [], notices: [], stores: [], sends: ['email'], noop: false } }, async () => {
    await deep.send({ kind: 'email', key: probe.key, to: ['you@example.invalid'], subject: probe.key, body: 'one email for this probe', host: probe.host, path: '/send' });
  });
}
`;
const RESOLVER_CODE = `import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const probe = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));
const note = (line: unknown): void => appendFileSync(probe.log, JSON.stringify(line) + '\\n');
const raised = (): boolean => existsSync(probe.log) && readFileSync(probe.log, 'utf8').includes('"raised"');

export default async function (deep: any): Promise<void> {
  deep.registerResolver((ask: any) => {
    if (ask?.key !== probe.key) return undefined;
    note({ resolved: ask.ask ?? ask.handle ?? null, because: probe.decision });
    return { answer: 'go', because: probe.decision };
  });
  await deep.schedule('ext.resolver.raise', { every: 1000, deadline: 60000, declares: { readings: [], notices: [], stores: [], sends: [], noop: true } }, async () => {
    if (raised()) return;
    const handle = await deep.asks.create({
      kind: 'choice', question: 'Go on with the probe?',
      options: [{ id: 'go', label: 'Go', decision: 'none' }, { id: 'stop', label: 'Stop', decision: 'none' }],
      recommended: 'go', deadline: Date.now() + 72 * 3600000, fallback: 'you', default: 'go', provisional: false, owner: 'you',
      key: probe.key, pinned_to: { kind: 'evidence', ref: probe.key },
    });
    note({ raised: handle });
  });
}
`;
const PROVIDER_CODE = `export default async function (deep: any): Promise<void> {
  deep.provide('${FEED_INTERFACE}', 'reading', ${JSON.stringify(FEED)}, async () => ({ n: 1 }));
}
`;
const PROVIDER2_CODE = `export default async function (_deep: any): Promise<void> {
}
`;
const USER_CODE = `export default async function (deep: any): Promise<void> {
  deep.use('${FEED_INTERFACE}', { optional: true });
}
`;

const choice = (key, question) => ({
  kind: 'choice', may_answer: 'trusted_path', question,
  options: [{ id: 'go', label: 'Go', decision: 'none' }, { id: 'stop', label: 'Stop', decision: 'none' }],
  recommended: 'go', deadline: Date.now() + 72 * 3600000, fallback: 'you', default: 'go', provisional: false, owner: 'you',
  key, pinned_to: { kind: 'evidence', ref: key },
});

export async function scene() {
  const { canonicalize, sha256Hex, d1Digest } = await dist('contracts');
  const { openRecord } = await dist('record');
  const { openAsks } = await dist('asks');
  const { openSupervisor } = await dist('supervisor');
  const { openExtensionHost, openTrust } = await dist('extension-host');
  const dir = tempDir('hub');
  const root = join(dir, 'r');
  mkdirSync(root, { recursive: true });
  const mail = await mailServer(dir);
  const host = `localhost:${mail.port}`;
  const log = join(dir, 'resolver.log');
  const key = sha256Hex('#3673 resolver probe');

  const sender = await seal(writePackage(join(dir, 'pkg/sender'), { id: SENDER, version: '1.0.0', access: { words: ['hosts'] } }, SENDER_CODE, { 'probe.json': JSON.stringify({ host, key: SEND_KEY }) }));
  const provider = await seal(writePackage(join(dir, 'pkg/provider1'), { id: PROVIDER, version: '1.0.0', provides: [{ interface: FEED_INTERFACE, kind: 'reading', minor: 0, digests: { 0: d1Digest(FEED) } }] }, PROVIDER_CODE));
  const user = await seal(writePackage(join(dir, 'pkg/user'), { id: USER, version: '1.0.0', uses: [{ interface: FEED_INTERFACE, minor: 0, digest: d1Digest(FEED) }] }, USER_CODE));
  const provider2 = await seal(writePackage(join(dir, 'pkg/provider2'), { id: PROVIDER, version: '2.0.0' }, PROVIDER2_CODE));

  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * 86_400_000 } } } });
  const trust = await openTrust({ record, now: Date.now });
  const seeding = await openExtensionHost({ record, supervisor, trust, home: root, release: [], now: Date.now, asks });
  let decision;
  let resolver;
  try {
    const first = await asks.raise({ writer: `ext:${RESOLVER}`, ...YOU }, 'extension.choice', choice(key, 'Go on with the probe, the first time?'));
    await asks.answer({ writer: 'cli', ...YOU }, first, { option: 'go' });
    decision = await asks.saveDecision({ writer: 'cli', ...YOU }, first, 'all');
    resolver = await seal(writePackage(join(dir, 'pkg/resolver'), { id: RESOLVER, version: '1.0.0' }, RESOLVER_CODE, { 'probe.json': JSON.stringify({ key, decision, log }) }));
    await seeding.install({ from: sender.folder, builtBy: null, grant: { record: [], hosts: [{ host, quota: { calls: 600, per_ms: 60_000 } }] } });
    await seeding.install({ from: resolver.folder, builtBy: null });
    await seeding.install({ from: provider.folder, builtBy: null });
    await seeding.install({ from: user.folder, builtBy: null });
  } finally {
    await seeding.close();
    await supervisor.close();
    await record.close();
  }

  const release = join(dir, 'release.json');
  writeFileSync(release, JSON.stringify([sender.entry, resolver.entry, provider.entry, user.entry, provider2.entry]));
  const confirm = join(dir, 'confirm');
  writeFileSync(confirm, 'confirmed');
  const hub = await startHub(root, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_RELEASE: release, NODE_EXTRA_CA_CERTS: mail.cert });
  const updateKey = sha256Hex(canonicalize({ update: PROVIDER, version: '2.0.0', users: [{ user: USER, uses: FEED_INTERFACE }] }));
  const sendKey = (plan) => sha256Hex(canonicalize({ send: SENDER, key: SEND_KEY, plan }));
  return { root, hub, mail, decision, key, log, provider2: provider2.folder, updateKey, sendKey };
}

async function startHub(root, env) {
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  track(child);
  let out = '';
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  const first = new Promise((resolve) => {
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      if (!out.includes('\n')) return;
      try { resolve(JSON.parse(out.split('\n')[0])); } catch { resolve(undefined); }
    });
    child.once('exit', () => resolve(undefined));
  });
  const line = await within(first, 180_000, `the hub's ready line (deep hub run --root ${root})`).catch(() => undefined);
  if (!line?.ready) throw Error(`the hub did not start (deep hub run --root ${root}): ${tail(err, 3000)}`);
  return { root, socket: String(line.socket), child, stderr: () => tail(err, 3000) };
}

export class Client {
  static async open(hub, role = 'cli') {
    const c = new Client();
    c.sock = net.connect(hub.socket);
    c.buffer = '';
    c.waiting = new Map();
    c.ids = 0;
    let hello;
    let greeted;
    const first = new Promise((resolve) => { hello = resolve; });
    const roled = new Promise((resolve) => { greeted = resolve; });
    c.sock.setEncoding('utf8');
    c.sock.on('data', (chunk) => {
      c.buffer += chunk;
      for (let i = c.buffer.indexOf('\n'); i >= 0; i = c.buffer.indexOf('\n')) {
        let line;
        try { line = JSON.parse(c.buffer.slice(0, i)); } catch { line = undefined; }
        c.buffer = c.buffer.slice(i + 1);
        if (!line) continue;
        hello();
        if (typeof line.id === 'string' && c.waiting.has(line.id)) c.waiting.get(line.id)(line);
        else if (line.role === role) greeted(line);
      }
    });
    c.sock.on('error', () => undefined);
    closers.push(async () => c.close());
    await within(first, 30_000, "the hub's hello on its socket");
    c.sock.write(`${JSON.stringify({ v: 1, hello: role, token: readFileSync(role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await within(roled, 30_000, `the ${role} role on the hub's socket`);
    return c;
  }
  call(method, params, ms = 600_000) {
    const id = `${method}#${++this.ids}`;
    const reply = new Promise((resolve) => this.waiting.set(id, resolve));
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return within(reply, ms, `the hub's reply to ${method}`);
  }
  async events() {
    const all = [];
    for (let after = 0; ;) {
      const reply = await this.call('events.read', { after, limit: 1000 }, 60_000);
      if (reply.error) throw Error(`events.read refused: ${JSON.stringify(reply.error)}`);
      const page = reply.result.events ?? [];
      all.push(...page);
      if (!reply.result.more || !page.length) return all;
      after = page[page.length - 1].log_pos;
    }
  }
  close() { this.sock.destroy(); }
}

export async function until(client, ms, done) {
  const end = Date.now() + ms;
  for (;;) {
    const events = await client.events();
    if (done(events) || Date.now() > end) return events;
    // deadline: a poll between reads of the hub's record; `ms` bounds the whole wait.
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export const dataOf = (event) => (typeof event.data === 'string' ? JSON.parse(event.data) : event.data ?? {});
export const handleOf = (event) => `ask:${event.id}`;
export const runsOf = (events, schedule) => events.filter((e) => e.kind === 'schedule.run' && dataOf(e).schedule === schedule).map((e) => ({ log_pos: e.log_pos, ...dataOf(e) }));
export const folders = (root, id) => {
  const at = join(root, 'extensions', id);
  return existsSync(at) ? readdirSync(at) : [];
};
export const installed = (root) => {
  const file = join(root, 'extensions/installed.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
};
