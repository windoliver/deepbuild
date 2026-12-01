import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const THROTTLE = join(CHECKOUT, 'scripts/throttle.mjs');
export const CORES = 8;
export const MEMORY = 200e9;
export const SLACK_MS = 30_000;

const PRELOAD = `import { readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
const machine = os.cpus.bind(os);
const pinned = () => JSON.parse(readFileSync(process.env.T3934_READINGS, 'utf8'));
os.loadavg = () => { const { load } = pinned(); return [load, load, load]; };
os.cpus = () => { const real = machine(); return Array.from({ length: pinned().cores }, (_, k) => real[k % real.length]); };
syncBuiltinESMExports();
`;

const STUB = `import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [name, mode, arg] = process.argv.slice(2);
const dir = process.env.T3934_DIR;
const note = (event, more = {}) => appendFileSync(join(dir, 'events.jsonl'), JSON.stringify({ name, event, at: Date.now(), pid: process.pid, ...more }) + '\\n');
note('start', { throttle: process.env.DEEP_THROTTLE ?? null });
const end = (status = 0) => { note('end'); process.exit(status); };
const stopped = () => existsSync(join(dir, name + '.stop')) || existsSync(join(dir, 'all.stop'));
if (mode === 'exit') end();
else if (mode === 'hold') setInterval(() => { if (stopped()) end(); }, 50);
else if (mode === 'drive') {
  const steps = JSON.parse(readFileSync(arg, 'utf8')).map((step, k) => ({ ...step, k, asked: false }));
  const env = { ...process.env };
  delete env.DEEP_THROTTLE_RUN;
  let live = 0;
  setInterval(() => {
    for (const step of steps) {
      if (step.asked || (step.go && !existsSync(join(dir, step.go + '.go')))) continue;
      step.asked = true;
      live += 1;
      const child = spawn(step.argv[0], step.argv.slice(1), { env, stdio: 'inherit' });
      note('asked', { step: step.k, job: step.name, child: child.pid ?? null });
      let over = false;
      const answer = (status) => { if (!over) { over = true; live -= 1; note('answered', { step: step.k, job: step.name, status }); } };
      child.on('error', (error) => answer('could not start: ' + error.message));
      child.on('exit', (status, signal) => answer(status ?? signal));
    }
    if (stopped() && !live) end();
  }, 25);
} else { note('unknown mode ' + mode); process.exit(2); }
`;

const UNSET = /^(?:DEEP_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$)/;
const underTest = () => Boolean(process.env.NODE_TEST_CONTEXT) || process.execArgv.includes('--test');

export function sandbox(t, { load, asideMin }) {
  if (!underTest()) throw Error('the suite runs only under node --test, where a request keeps the table DEEP_THROTTLE_TABLE names');
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-3934-')));
  const table = join(dir, 'table'), home = join(dir, 'user');
  for (const folder of [table, home, join(dir, 'tmp')]) mkdirSync(folder);
  writeFileSync(join(dir, 'stub.mjs'), STUB);
  writeFileSync(join(dir, 'preload.mjs'), PRELOAD);
  writeFileSync(join(dir, 'events.jsonl'), '');
  const readings = join(dir, 'readings.json');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name)));
  Object.assign(env, {
    HOME: home, XDG_CACHE_HOME: join(home, '.cache'), TMPDIR: join(dir, 'tmp'), DEEP_THROTTLE_TABLE: table, DEEP_THROTTLE_READINGS: readings,
    DEEP_THROTTLE_ASIDE_MIN: String(asideMin), NODE_OPTIONS: `--import=${join(dir, 'preload.mjs')}`, T3934_DIR: dir, T3934_READINGS: readings,
  });
  const box = { dir, table, home, env, readings, asideMs: asideMin * 60_000, stub: join(dir, 'stub.mjs'), children: [] };
  setLoad(box, load);
  t.after(async () => {
    try { writeFileSync(join(dir, 'all.stop'), ''); } catch {}
    await until(() => box.children.every((child) => !running(child)), 5_000); // deadline: the stubs were told to stop; what is left after 5 s is stopped by its group
    for (const child of box.children) stopGroup(child);
    rmSync(dir, { recursive: true, force: true });
  });
  return box;
}

export function setLoad(box, load) {
  writeFileSync(`${box.readings}.tmp`, JSON.stringify({ memory: MEMORY, load, cores: CORES }));
  renameSync(`${box.readings}.tmp`, box.readings);
  box.load = load;
}

export function stopGroup(child) {
  if (Number.isInteger(child.pid) && child.pid > 1 && running(child)) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
}

const words = (box, argv) => argv.map((word) => (word === process.execPath ? 'node' : word === THROTTLE ? 'throttle.mjs' : word === box.stub ? 'stub.mjs' : redact(box, word))).join(' ');

export function start(box, argv, { env = {}, label = words(box, argv) } = {}) {
  const asked = Date.now();
  const child = spawn(argv[0], argv.slice(1), { cwd: box.dir, env: { ...box.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.children.push(child);
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.stderr.on('data', (chunk) => { out += chunk; });
  child.on('error', (error) => { out += `could not start: ${error.message}\n`; child.status ??= 'no start'; child.ended ??= Date.now(); });
  child.on('close', (status, signal) => { child.status = status ?? signal; child.ended = Date.now(); });
  return Object.assign(child, { label, asked, output: () => out, named: `\`${label}\` (throttle pid ${child.pid})` });
}
export const running = (child) => child.ended === undefined;

export const stubCommand = (box, name, mode, ...rest) => [process.execPath, box.stub, name, mode, ...rest];
export const throttleArgv = (cls, options, command) => [process.execPath, THROTTLE, cls, ...options, '--', ...command];

export const request = (box, cls, name, { wait, mode = 'exit' }) => Object.assign(start(box, throttleArgv(cls, ['--wait', String(wait)], stubCommand(box, name, mode))), { stubName: name });

export function admittedRun(box, name, jobs, { wait }) {
  const file = join(box.dir, `${name}.steps.json`);
  writeFileSync(file, JSON.stringify(jobs.map((job) => ({ name: job.name, go: job.go, argv: throttleArgv('test', ['--wait', '10'], stubCommand(box, job.name, 'hold')) }))));
  const argv = throttleArgv('test', ['--wait', String(wait)], stubCommand(box, name, 'drive', file));
  return Object.assign(start(box, argv, { env: { DEEP_THROTTLE_RUN: '0' }, label: `DEEP_THROTTLE_RUN=0 ${words(box, argv)}` }), { stubName: name });
}

export const finish = (box, name) => writeFileSync(join(box.dir, `${name}.stop`), '');
export const release = (box, name) => writeFileSync(join(box.dir, `${name}.go`), '');

const jsonLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
  try { return [JSON.parse(line)]; } catch { return []; }
}) : []);
export const notes = (box) => jsonLines(join(box.dir, 'events.jsonl'));
export const startOf = (box, name) => notes(box).find((e) => e.name === name && e.event === 'start');
export const endOf = (box, name) => notes(box).find((e) => e.name === name && e.event === 'end');
export const askedJob = (box, job) => notes(box).find((e) => e.event === 'asked' && e.job === job);
export const tableLog = (box) => jsonLines(join(box.table, 'log')).map((e) => ({ ...e, ms: Date.parse(e.at) }));
export const entriesOf = (box, child, event) => tableLog(box).filter((e) => e.event === event && e.pid === child.pid);
export const entryOf = (box, child, event) => entriesOf(box, child, event)[0];
export const passedThrough = (box, job) => {
  const asked = askedJob(box, job);
  return Boolean(asked) && tableLog(box).some((e) => e.event === 'passed' && e.pid === asked.child);
};

export async function until(check, ms) {
  const over = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > over) return false;
    await new Promise((done) => setTimeout(done, 25)); // deadline: one look of a wait that ends on its event or at its bound
  }
}
export async function endedWithin(child, ms) {
  await until(() => !running(child), ms); // deadline: the caller's bound on a process ending
  return running(child) ? null : child.status;
}
export const refusedNoGrant = (child) => child.status === 3 && /^INCONCLUSIVE no grant: /m.test(child.output());

export async function holdsStill(check, ms) {
  const over = Date.now() + ms;
  while (Date.now() < over) {
    if (!check()) return false;
    await new Promise((done) => setTimeout(done, 25)); // deadline: one look of a watch for something that must not happen, ended at its bound
  }
  return check();
}

export async function inLine(box, want, stopped = () => false) {
  const file = join(box.table, 'load.log');
  const alive = [];
  let read = jsonLines(file).length, last = 0;
  const over = Date.now() + 60_000;
  try {
    for (;;) {
      if (stopped()) return null;
      for (const sample of jsonLines(file).slice(read)) {
        read += 1;
        const done = alive.shift();
        if (done) stopGroup(done);
        if (sample.waiting && want(sample.waiting)) return sample.waiting;
      }
      if (Date.now() > over) return null;
      if (alive.length < 4 && Date.now() >= last + 400) {
        alive.push(start(box, [process.execPath, THROTTLE, 'load'], { label: 'throttle.mjs load' }));
        last = Date.now();
      }
      await new Promise((done) => setTimeout(done, 25)); // deadline: one look of the wait for a sample that counts the request in line, bounded at 60 s
    }
  } finally {
    for (const child of alive) stopGroup(child);
  }
}

const HOST = hostname().split('.')[0];

export function redact(box, text) {
  let out = String(text);
  for (const [path, name] of [[box.home, '~'], [box.dir, '<sandbox>'], [CHECKOUT, '<checkout>'], [homedir(), '~'], [realpathSync(tmpdir()), '<tmp>'], [tmpdir(), '<tmp>']]) {
    if (path.length < 2) continue;
    out = out.replaceAll(`/private${path}`, name).replaceAll(path, name).replaceAll(path.replace(/^\/private/, ''), name);
  }
  return HOST.length > 2 ? out.replaceAll(HOST, '<host>') : out;
}

export function dump(box, ...children) {
  const tail = (text, size) => (text.length > size ? `…${text.slice(-size)}` : text);
  return redact(box, [
    `the pinned load is ${box.load} on ${CORES} cores; DEEP_THROTTLE_ASIDE_MIN is ${box.asideMs / 60_000} (${box.asideMs / 1000} s)`,
    `notes:\n${tail(notes(box).map((e) => JSON.stringify(e)).join('\n'), 5_000)}`,
    `log:\n${tail(tableLog(box).map(({ ms, ...e }) => JSON.stringify(e)).join('\n'), 5_000)}`,
    ...children.flat().filter(Boolean).map((child) => `${child.label}: ${running(child) ? 'still running' : `exit ${child.status}`}\n${tail(child.output(), 1_500)}`),
  ].join('\n'));
}
