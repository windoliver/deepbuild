import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const COUNTERS = fileURLToPath(new URL('./stand-ins/counters.mjs', import.meta.url));
const GH = fileURLToPath(new URL('./stand-ins/gh.mjs', import.meta.url));

export const CORES = 8;
export const QUIET = { idle: 6, load: 1 };
export const IDLE_UNDER_LOAD = { idle: 6, load: 2 * CORES };
export const BUSY = { idle: 2, load: 1 };
export const TASK = 'fixture-bench';
export const WAIT_MS = 150; // deadline: the fixture bench's own wait, which a sample times; the planted regression doubles it
export const SLOW = { timeout: 900_000 }; // deadline: a scene runs up to three windows of 42 timed samples a commit, on a loaded machine

export const criterionId = (number, text) => `#${number}.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
export const budgetLine = (number) => `\`${TASK}\` holds its p50 within its margin of its merge base (fixture ${number})`;
export const PROVEN = { done: true, text: "The fixture's other behaviour holds" };

export function issueBody(number, other = PROVEN) {
  return `A fixture issue.\n\n### Acceptance criteria\n- [${other.done ? 'x' : ' '}] ${other.text}\n- [ ] ${budgetLine(number)}\n\n### Depends on\n- none\n`;
}

export const bench = (ms) => [
  "import { appendFileSync } from 'node:fs';",
  'const log = process.env.SAMPLES_1116;',
  "if (log) appendFileSync(log, Date.now() + ' start\\n');",
  `await new Promise((done) => setTimeout(done, ${ms}));`, // deadline: the bench's wait, the work a sample times
  "if (log) appendFileSync(log, Date.now() + ' end\\n');",
  '',
].join('\n');

const manifest = (numbers) => ({
  tasks: [{
    id: TASK,
    command: ['node', 'bench.mjs'],
    margin: 0.3,
    limits: {},
    initialReason: 'A fixture task, judged against its merge base only.',
    criteria: numbers.map((number) => criterionId(number, budgetLine(number))),
  }],
});

const UNSET = /^(?:DEEP_|GIT_|GH_|CARGO_|PLANT_|NODE_OPTIONS$|NODE_PATH$|NODE_TEST_CONTEXT$|MAKEFLAGS$|MFLAGS$|RUSTC_WRAPPER$|XDG_CACHE_HOME$|SAMPLES_1116$)/;

export function envOf(box, machine, more = {}) {
  const kept = Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name)));
  return {
    ...kept,
    PATH: [box.bin, dirname(process.execPath), process.env.PATH].join(':'),
    HOME: box.home,
    TMPDIR: box.tmp,
    XDG_CACHE_HOME: box.cache,
    DEEP_THROTTLE_TABLE: box.table,
    GH_1116_STATE: box.gh,
    GIT_CONFIG_NOSYSTEM: '1',
    NODE_OPTIONS: `--import=${pathToFileURL(COUNTERS).href}`,
    PLANT_1116_CORES: String(CORES),
    PLANT_1116_IDLE: String(machine.idle),
    PLANT_1116_LOAD: String(machine.load),
    ...more,
  };
}

export function sandbox(after) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1116-')));
  const box = { dir, home: join(dir, 'home'), table: join(dir, 'table'), bin: join(dir, 'bin'), gh: join(dir, 'gh'), tmp: join(dir, 'tmp'), cache: join(dir, 'cache'), runs: [] };
  for (const folder of [box.home, box.table, box.bin, box.gh, box.tmp, box.cache]) mkdirSync(folder);
  const stub = (name, text) => {
    writeFileSync(join(box.bin, name), text);
    chmodSync(join(box.bin, name), 0o755);
  };
  stub('gh', `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(GH)} "$@"\n`);
  stub('npm', '#!/bin/sh\nexit 0\n');
  stub('cargo', '#!/bin/sh\necho "cargo stand-in: the fixture holds no crate" >&2\nexit 101\n');
  after(async () => {
    for (const run of box.runs) {
      if (!run.done) {
        try {
          process.kill(-run.pid, 'SIGKILL');
        } catch {}
      }
    }
    await Promise.all(box.runs.map((run) => run.ended));
    rmSync(dir, { recursive: true, force: true });
  });
  return box;
}

const IDENTITY = { GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };
const gitIn = (box, cwd) => (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: { ...envOf(box, QUIET), ...IDENTITY }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export function fixture(box, numbers) {
  const origin = join(box.dir, 'origin.git'), work = join(box.dir, 'work'), checkout = join(box.dir, 'checkout');
  gitIn(box, box.dir)('init', '-q', '--bare', '-b', 'main', origin);
  mkdirSync(join(work, 'benchmarks'), { recursive: true });
  const git = gitIn(box, work);
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', origin);
  writeFileSync(join(work, 'bench.mjs'), bench(WAIT_MS));
  writeFileSync(join(work, 'benchmarks/budgets.json'), `${JSON.stringify(manifest(numbers), null, 2)}\n`);
  git('add', '-A');
  git('commit', '-qm', 'The fixture: one bench and the task that times it');
  git('push', '-q', 'origin', 'main');
  gitIn(box, box.dir)('clone', '-q', origin, checkout);
  cpSync(join(CHECKOUT, 'scripts'), join(checkout, 'scripts'), { recursive: true });
  return { work, checkout, git, head: () => git('rev-parse', 'HEAD') };
}

export function writeIssue(box, number, body) {
  writeFileSync(join(box.gh, `issue-${number}.json`), JSON.stringify({ number, state: 'OPEN', body, comments: [] }));
}

export function merge(repo, { branch, from, number, files }) {
  repo.git('checkout', '-q', '-b', branch, from);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo.work, path)), { recursive: true });
    writeFileSync(join(repo.work, path), text);
  }
  repo.git('add', '-A');
  repo.git('commit', '-qm', `${branch}\n\nPart of #${number}`);
  repo.git('checkout', '-q', 'main');
  repo.git('merge', '-q', '--no-ff', '-m', `Merge ${branch}\n\nPart of #${number}`, branch);
  repo.git('push', '-q', 'origin', 'main');
  return { commit: repo.git('rev-parse', 'HEAD'), base: from };
}

function start(box, name, args, env, cwd) {
  const asked = Date.now();
  const child = spawn(process.execPath, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const run = { name: `${name} (throttle pid ${child.pid})`, pid: child.pid, asked, output: '', done: false, status: null };
  child.stdout.on('data', (chunk) => { run.output += chunk; });
  child.stderr.on('data', (chunk) => { run.output += chunk; });
  run.ended = new Promise((done) => child.on('close', (status, signal) => {
    Object.assign(run, { done: true, status: status ?? signal });
    done(run);
  }));
  box.runs.push(run);
  return run;
}

export function openWindow(box, repo, machine, { wait, samples, name = 'the window' }) {
  return start(box, `${name}, asked with ${machine.idle} of ${CORES} cores idle at a load of ${machine.load}`, [join(repo.checkout, 'scripts/throttle.mjs'), 'window', '--wait', String(wait)], envOf(box, machine, samples ? { SAMPLES_1116: samples } : {}), repo.checkout);
}

export function ask(box, repo, cls, { name, seconds, wait }) {
  const marks = join(box.dir, `${name}.marks`);
  const code = `const fs = require('node:fs'); const mark = (what) => fs.appendFileSync(${JSON.stringify(marks)}, Date.now() + ' ' + what + '\\n'); mark('start'); setTimeout(() => mark('end'), ${seconds * 1000});`; // deadline: the command's own length, which a held grant lasts
  const run = start(box, `the ${cls} request ${name}`, [join(repo.checkout, 'scripts/throttle.mjs'), cls, '--wait', String(wait), '--', process.execPath, '-e', code], envOf(box, QUIET), repo.checkout);
  return Object.assign(run, { marks });
}

export const marksOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => {
  const [at, what] = line.split(' ');
  return { at: Number(at), what };
}) : []);

export function tableLog(box) {
  const file = join(box.table, 'log');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

export const windowEntry = (log, event, run) => log.find((entry) => entry.event === event && entry.pid === run.pid);

export function recordsOf(box) {
  const folder = join(box.home, '.deepbuild', 'lanes');
  const records = {};
  for (const name of existsSync(folder) ? readdirSync(folder) : []) {
    const [, commit] = name.match(/-budget-window-([0-9a-f]{40})\.json$/) ?? [];
    if (commit) records[commit] = JSON.parse(readFileSync(join(folder, name), 'utf8'));
  }
  return records;
}

export const rowOf = (record) => record?.tests?.find(({ id }) => id === TASK);
export const issueOf = (box, number) => JSON.parse(readFileSync(join(box.gh, `issue-${number}.json`), 'utf8'));
export const statesOf = (box, numbers) => Object.fromEntries(numbers.map((number) => [number, issueOf(box, number).state]));
export const ghCalls = (box) => (existsSync(join(box.gh, 'calls.jsonl')) ? readFileSync(join(box.gh, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
export const markOf = (box) => {
  const file = join(box.home, '.deepbuild', 'budget-window', 'mark');
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
};

export async function until(what, check, ms) {
  const end = Date.now() + ms; // deadline: the caller's bound on the wait
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) assert.fail(`${what} didn't come within ${ms / 1000} s`);
    await new Promise((done) => setTimeout(done, 100)); // deadline: one look every 100 ms, inside the caller's bound
  }
}

export function windowAsked(box, run) {
  try {
    const { grants = [], requests = [] } = JSON.parse(readFileSync(join(box.table, 'table.json'), 'utf8'));
    return [...requests, ...grants].some((entry) => entry.window && entry.pid === run.pid);
  } catch {
    return false;
  }
}

export function dump(box, ...runs) {
  const said = runs.filter(Boolean).map((run) => `--- ${run.name}, ended ${run.done ? run.status : 'not yet'}:\n${run.output.slice(-3000)}`);
  return [...said, `--- the throttle log:\n${tableLog(box).slice(-40).map((entry) => JSON.stringify(entry)).join('\n')}`].join('\n');
}

export async function marked(box, repo) {
  const run = openWindow(box, repo, QUIET, { wait: 1, name: 'the first window, which marks main' }); // deadline: a quiet window is granted after its five-second reading
  await run.ended;
  assert.equal(run.status, 0, `the first window must mark main and end 0\n${dump(box, run)}`);
  return repo.head();
}
