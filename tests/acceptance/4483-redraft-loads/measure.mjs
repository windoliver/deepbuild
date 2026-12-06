import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { loadavg, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const [helper] = process.argv.slice(2);
const RUNS = 5;
const WARM_ASKS = 100;
const MIN_SAMPLES = 200;
const MIN_RUN_MS = 150;

function thisUsersOpenFiles() {
  if (process.platform !== 'darwin') return null;
  try {
    const out = execFileSync('/usr/sbin/lsof', ['-u', String(userInfo().uid), '-n', '-P', '-w', '-F', 'f'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').filter((line) => /^f\d+$/.test(line)).length;
  } catch (error) {
    const out = String(error.stdout ?? '');
    return out ? out.split('\n').filter((line) => /^f\d+$/.test(line)).length : null;
  }
}

function serve(argv) {
  const child = spawn(argv[0], argv.slice(1), { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  const waiting = [];
  const queued = [];
  lines.on('line', (line) => {
    const take = waiting.shift();
    if (take) take(line);
    else queued.push(line);
  });
  const next = () => (queued.length ? Promise.resolve(queued.shift()) : new Promise((done) => waiting.push(done)));
  return {
    child,
    async ask(line) {
      child.stdin.write(`${line}\n`);
      const head = await next();
      const body = [];
      if (head.startsWith('OK ')) for (let k = Number(head.slice(3)); k > 0; k--) body.push(await next());
      return [head, ...body];
    },
  };
}

const p95 = (samples) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
};

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4483-loads-')));
const holderCode = "const fs = require('node:fs'); fs.openSync(process.argv[1], 'w'); process.stdout.write('ready\\n'); process.stdin.resume();";
const holder = spawn(process.execPath, ['-e', holderCode, join(dir, 'held.txt')], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, DEEP_RUN_TOKEN: 'deep-4483-run-token' } });
await once(holder.stdout, 'data');
const helperServe = serve([helper, 'serve']);
const dirHex = Buffer.from(dir, 'utf8').toString('hex');

const reads = {
  table: 'table',
  groupMembers: `members ${holder.pid}`,
  groupCpu: `cpu ${holder.pid}`,
  openUnder: `open ${process.pid} ${dirHex}`,
  tokenOf: `token ${holder.pid}`,
  memoryPressure: 'pressure',
};

const openFilesBefore = thisUsersOpenFiles();
const machine = fingerprint();
const results = {};
let bad = null;
for (const [name, line] of Object.entries(reads)) {
  for (let k = 0; k < WARM_ASKS; k++) await helperServe.ask(line);
  const runs = [];
  const idle = [];
  const loads = [];
  const counts = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0];
    const mark = idleMark();
    const samples = [];
    const began = performance.now();
    while (samples.length < MIN_SAMPLES || performance.now() - began < MIN_RUN_MS) {
      const at = performance.now();
      const answer = await helperServe.ask(line);
      samples.push(performance.now() - at);
      if (!answer[0].startsWith('OK ')) bad ??= `${name} answered ${answer[0]}`;
    }
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    runs.push(p95(samples));
    counts.push(samples.length);
  }
  results[name] = { runs, idle, loads, counts };
}
const openFilesAfter = thisUsersOpenFiles();

helperServe.child.stdin.end();
holder.kill('SIGKILL');
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ fingerprint: machine, openFiles: { before: openFilesBefore, after: openFilesAfter }, reads: results, bad }));
