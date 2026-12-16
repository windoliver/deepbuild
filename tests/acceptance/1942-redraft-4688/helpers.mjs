import { cores, loadNow, plantedLoad } from './pin.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export { fingerprint };

const root = fileURLToPath(new URL('../../../', import.meta.url));
const HOST = 'bench';
const LINES = 20;
// deadline: ssh gives up on a VM that doesn't answer within 10 s, so a stopped VM reads BLOCKED instead of hanging
const SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ControlMaster=no', '-o', 'ControlPath=none'];
const wall = () => performance.timeOrigin + performance.now();
const hostMs = (nanoseconds) => Number(BigInt(nanoseconds) / 1000n) / 1000;

export async function hostWorld() {
  const dist = join(root, 'packages', 'hub', 'dist', 'hosts.js');
  const source = join(root, 'packages', 'hub', 'src', 'hosts.ts');
  if (!existsSync(dist) || statSync(dist).mtimeMs < statSync(source).mtimeMs)
    throw Error('BLOCKED: packages/hub/dist/hosts.js is missing or older than packages/hub/src/hosts.ts; run npm ci and npm run build --workspaces in this checkout first');
  const lima = join(homedir(), '.lima', 'deep-ubuntu', 'ssh.config');
  if (!existsSync(lima)) throw Error("BLOCKED: this Mac's Lima VM deep-ubuntu has no ssh.config under ~/.lima/deep-ubuntu; start the VM");
  const values = new Map();
  for (const line of readFileSync(lima, 'utf8').split('\n')) {
    const m = /^\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (m) values.set(m[1], m[2].replace(/^"(.*)"$/, '$1'));
  }
  const missing = ['Port', 'User', 'IdentityFile', 'UserKnownHostsFile', 'HostKeyAlias'].filter((key) => !values.get(key));
  if (missing.length) throw Error(`BLOCKED: deep-ubuntu's ssh.config gives no ${missing.join(', ')}`);
  const home = mkdtempSync(join(tmpdir(), 'deep-1942-budgets-'));
  const realHome = process.env.HOME;
  const config = join(home, '.ssh', 'config');
  let hosts;
  const close = () => {
    hosts?.close();
    process.env.HOME = realHome;
    rmSync(home, { recursive: true, force: true });
  };
  try {
    mkdirSync(join(home, '.ssh'), { mode: 0o700 });
    copyFileSync(values.get('UserKnownHostsFile'), join(home, '.ssh', 'known_hosts'));
    writeFileSync(config, [`Host ${HOST}`, '  HostName 127.0.0.1', `  Port ${values.get('Port')}`, `  User ${values.get('User')}`, `  IdentityFile ${values.get('IdentityFile')}`,
      '  IdentitiesOnly yes', `  UserKnownHostsFile ${join(home, '.ssh', 'known_hosts')}`, `  HostKeyAlias ${values.get('HostKeyAlias')}`, ''].join('\n'), { mode: 0o600 });
    let kernel;
    try {
      kernel = execFileSync('ssh', ['-F', config, ...SSH, HOST, 'uname -r'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      throw Error(`BLOCKED: deep-ubuntu can't be reached over SSH: ${String(error?.stderr ?? error?.message).trim().slice(-300)}`);
    }
    process.env.HOME = home;
    const { Hosts } = await import(pathToFileURL(dist).href);
    hosts = new Hosts({
      root: home, now: Date.now, plant: undefined,
      raise: () => Promise.reject(Error('this suite answers no asks')),
      append: async () => undefined, put: async () => '', raw: async () => [], replay: async () => undefined, unknown: async () => undefined, on: () => undefined,
    });
    return { hosts, kernel, config, close };
  } catch (error) {
    close();
    throw error;
  }
}

function hostOffset(config) {
  return new Promise((resolve, reject) => {
    const child = spawn('ssh', ['-F', config, ...SSH, HOST, 'while read -r x; do date +%s%N; done'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const samples = [];
    let sent = 0;
    let buffer = '';
    let err = '';
    const ask = () => {
      sent = wall();
      child.stdin.write('x\n');
    };
    child.stdin.on('error', () => undefined);
    child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
    child.stdout.setEncoding('utf8').on('data', (d) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at).trim();
        buffer = buffer.slice(at + 1);
        const back = wall();
        if (/^\d{15,}$/.test(line)) samples.push({ trip: back - sent, offset: hostMs(line) - (sent + back) / 2 });
        if (samples.length < 9) ask();
        else child.stdin.end();
      }
    });
    child.on('error', (error) => reject(Error(`BLOCKED: ssh to deep-ubuntu for its clock didn't start: ${error.message}`)));
    child.on('close', () => {
      if (samples.length < 9) return reject(Error(`BLOCKED: deep-ubuntu's clock couldn't be read over SSH: ${err.trim().slice(-300)}`));
      resolve(samples.slice(1).reduce((best, s) => (s.trip < best.trip ? s : best)).offset);
    });
    ask();
  });
}

export async function factsRun(world, refreshes) {
  const each = [];
  const start = loadNow();
  const mark = idleMark();
  for (let k = 0; k < refreshes; k++) {
    const asked = Date.now();
    const began = performance.now();
    const { facts } = await world.hosts.facts(HOST, true);
    each.push(performance.now() - began);
    assert.equal(facts?.system?.value?.kernel, world.kernel, `a refresh of ${HOST}'s facts must hold the kernel release uname -r gives there, ${world.kernel}: ${JSON.stringify(facts?.system)}`);
    assert.ok(Number(facts.system.as_of) >= asked, `a refresh of ${HOST}'s facts must be a reading taken now, over SSH, not one kept from before: as_of ${facts.system.as_of}, asked at ${asked}`);
  }
  const idle = idleSince(mark);
  return { ms: Math.max(...each), idle, load: { start, end: loadNow() } };
}

export async function lagRun(world) {
  const offset = await hostOffset(world.config);
  const token = randomBytes(24).toString('base64url');
  const lines = [];
  let text = '';
  const start = loadNow();
  const mark = idleMark();
  const { ended } = world.hosts.run({
    host: HOST, run: `run-${token}`, token, env: {},
    argv: ['/bin/sh', '-c', `sleep 1; i=0; while [ $i -lt ${LINES} ]; do echo "$i $(date +%s%N)"; i=$((i + 1)); sleep 0.1; done`],
    output: {
      stdout: (chunk) => {
        const at = wall();
        text += Buffer.from(chunk).toString('utf8');
        for (let cut = text.indexOf('\n'); cut >= 0; cut = text.indexOf('\n')) {
          const line = text.slice(0, cut);
          text = text.slice(cut + 1);
          const m = /^(\d+) (\d{15,})$/.exec(line);
          lines.push(m ? { n: Number(m[1]), lag: at - (hostMs(m[2]) - offset) } : { n: line, lag: Number.NaN });
        }
      },
      stderr: () => undefined,
    },
  });
  const end = await ended;
  const idle = idleSince(mark);
  const load = { start, end: loadNow() };
  assert.equal(end?.code, 0, `the remote run ${token} on ${HOST} must end 0, and ended ${JSON.stringify(end)}`);
  assert.deepEqual(lines.map(({ n }) => n), Array.from({ length: LINES }, (_, n) => n), `the remote run ${token} must stream its ${LINES} lines in order, each once`);
  return { ms: Math.max(...lines.map(({ lag }) => lag)), idle, load, token };
}

export async function fiveAfterWarmUp(once) {
  await once();
  const runs = [];
  for (let k = 0; k < 5; k++) runs.push(await once());
  return runs;
}

export function decide(t, what, limit, runs, machine) {
  const idle = runs.map((run) => run.idle);
  const loads = runs.map((run) => run.load);
  const verdict = judgeLimit({ limit, runs: runs.map((run) => run.ms), fingerprint: machine, loads, idle });
  const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 2000) }).status === 'PASS';
  const spare = idle.every((cores) => typeof cores === 'number' && cores >= 1000);
  const shown = `${what}: ${verdict.status} on five runs of ${runs.map((run) => run.ms.toFixed(1)).join(', ')} ms against ${limit} ms, with ${JSON.stringify(idle)} thousandths of a core idle over them and the one-minute load planted at ${plantedLoad} on ${cores} cores${verdict.reason ? `: ${verdict.reason}` : ''}`;
  if (verdict.status === 'INCONCLUSIVE' && !(fit && spare)) {
    t.skip(`INCONCLUSIVE ${shown}`);
    return verdict;
  }
  assert.equal(verdict.status, 'PASS', shown);
  return verdict;
}
