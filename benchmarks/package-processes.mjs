import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAsks } from '../packages/asks/dist/index.js';
import { openExtensionHost, openTrust, packageDigest } from '../packages/extension-host/dist/index.js';
import { openRecord } from '../packages/record/dist/index.js';
import { openSupervisor } from '../packages/supervisor/dist/index.js';
import { readSinceStart } from './process-reader.mjs';

const PACKAGES = fileURLToPath(new URL('../packages/', import.meta.url));
const SHIPPED = [
  'channels/chat', 'channels/email', 'channels/paseo', 'channels/text',
  'jobs/asset-tools', 'jobs/bakes', 'jobs/encode', 'jobs/foley', 'jobs/import', 'jobs/score', 'jobs/speech', 'jobs/typeset',
  'sources/gmail', 'sources/linear',
];
const SOURCE_HOSTS = { 'sources/gmail': 'gmail.googleapis.com', 'sources/linear': 'api.linear.app' };
const MINUTE = 60_000;
const IDLE_MINUTES = 10;

const manifestIn = (folder) => JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8'));
const runs = (pid) => /^[^Z\s]/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim());

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-pkgs-')));
const home = join(dir, 'h');
mkdirSync(home);
let clock = Date.now();
const now = () => clock;
const record = await openRecord({ path: join(dir, 'ledger.db'), now });
const asks = await openAsks({ record, now, deliver: () => undefined });
const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
const trust = await openTrust({ record, now });
const models = createServer((request, response) => {
  request.resume();
  request.on('end', () => response.writeHead(200, { 'content-type': 'application/json' }).end('{"outputs":{}}'));
});
await new Promise((resolve) => models.listen(0, '127.0.0.1', resolve));
const started = [];
const start = supervisor.start.bind(supervisor);
supervisor.start = async (spec) => {
  const answer = await start(spec);
  if (answer.status === 'started') started.push({ cwd: spec.cwd, pid: answer.pid });
  return answer;
};
const secrets = new Map();
const host = await openExtensionHost({
  record, supervisor, trust, home, release: [], now, asks,
  secrets: { get: async (key) => secrets.get(key), set: async (key, value) => { secrets.set(key, value); }, delete: async (key) => { secrets.delete(key); } },
  http: async (request) => { throw Error(`no source call is made here, and ${request.url} was asked for`); },
  canvas: async () => ({ outcome: 'qualified' }),
});

function folderOf(name, index) {
  const from = join(PACKAGES, name);
  const manifest = manifestIn(from);
  if (!(manifest.job_tools ?? []).some((tool) => tool.host !== undefined)) return from;
  const to = join(dir, `p${index}`);
  cpSync(from, to, { recursive: true });
  for (const tool of manifest.job_tools) if (tool.host !== undefined) tool.host = `127.0.0.1:${models.address().port}`;
  writeFileSync(join(to, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(to);
  writeFileSync(join(to, 'deepbuild.json'), JSON.stringify(manifest));
  return to;
}

try {
  await host.ready();
  for (const [index, name] of SHIPPED.entries()) {
    const reached = SOURCE_HOSTS[name];
    const installed = await host.install({ from: folderOf(name, index), builtBy: null, grant: reached ? { hosts: [{ host: reached, quota: { calls: 1_000_000, per_ms: 60 * MINUTE } }] } : {} });
    const checked = await host.check(installed);
    if (!checked.passed) throw Error(`${installed.id} failed conformance: ${checked.reasons.join('; ')}`);
    const loaded = await host.load(installed);
    if (loaded.status !== 'loaded') throw Error(`${installed.id} didn't load: ${loaded.reason}`);
  }
  for (let minute = 0; minute <= IDLE_MINUTES; minute++) {
    clock += MINUTE;
    await host.tick();
  }
  const pids = new Map();
  for (const { cwd, pid } of started) {
    let id;
    try { id = manifestIn(cwd).id; } catch { continue; }
    if (runs(pid)) pids.set(id, [...(pids.get(id) ?? []), pid]);
  }
  const packages = {};
  let footprintBytes = 0;
  let processes = 0;
  for (const { id } of await host.loaded()) {
    const mine = pids.get(id) ?? [];
    processes += mine.length;
    const read = mine.map((pid) => readSinceStart(pid).total.footprintBytes);
    packages[id] = !mine.length ? 'asleep' : read.includes(null) ? null : read.reduce((sum, bytes) => sum + bytes, 0);
    footprintBytes = footprintBytes === null || packages[id] === null ? null : footprintBytes + (mine.length ? packages[id] : 0);
  }
  console.log(JSON.stringify({ idleMinutes: IDLE_MINUTES, processes, asleep: Object.values(packages).filter((held) => held === 'asleep').length, footprintBytes, packages }));
} finally {
  await host.close().catch(() => undefined);
  await supervisor.close().catch(() => undefined);
  await record.close().catch(() => undefined);
  models.close();
  rmSync(dir, { recursive: true, force: true });
}
