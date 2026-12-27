import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { appendFileSync, closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SESSION = 'suite-6405';
export const COORDINATOR = 'coord-test-runs';
export const LONG = { timeout: 15 * 60_000 };
export const MINUTE = 60_000;
const BRANCH = 'claude/i6405-small';
const STATE = /\b(?:PASS|RED|FAIL|INCONCLUSIVE|BLOCKED|INVALID)\b/;
const NOT_RUN = /\bnot[ _-]run\b|\bunrun\b|\bdid(?:n't| not) run\b|\bnever ran\b/i;
const OF_THE_TEST_RUN = /^(?:DEEP_|GIT_|XDG_|npm_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|CARGO_|MAKEFLAGS$|MFLAGS$)/;

export async function until(box, look, ms) {
  const signal = AbortSignal.timeout(ms);
  for (;;) {
    const change = once(box.changes, 'change', { signal }).catch(() => {});
    const seen = look();
    if (seen || signal.aborted) return seen;
    await change;
  }
}

const outside = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OF_THE_TEST_RUN.test(name)));

export function check(t, text) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6405-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const folder = join(dir, 'i6405plan');
  mkdirSync(folder);
  writeFileSync(join(folder, 'plan'), typeof text === 'string' ? text : JSON.stringify(text, null, 2));
  const ran = spawnSync(process.execPath, ['scripts/spark-run.mjs', 'check', folder], { cwd: CHECKOUT, env: outside, encoding: 'utf8', timeout: 2 * MINUTE });
  const lines = ran.stdout.split('\n').filter((line) => line.trim());
  return { status: ran.status, lines, refusals: lines.filter((line) => line.startsWith('REFUSED ')), shown: `exit ${ran.status}\n${ran.stdout}${ran.stderr}`.replaceAll(dir, '<sandbox>').slice(0, 3_000) };
}

export const names = (line, word) => new RegExp(`(?<![\\w-])${word}(?![\\w-])`).test(line);

const write = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};

const small = (notes) => ({
  'package.json': JSON.stringify({ name: 'small', version: '1.0.0', private: true, scripts: { build: 'node tools/build.mjs', broken: 'node tools/broken.mjs' } }),
  '.npmrc': 'offline=true\naudit=false\nfund=false\nupdate-notifier=false\n',
  '.gitignore': 'node_modules\ntarget\n',
  'shared.txt': 'as committed\n',
  'tools/note.mjs': `import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const note = (what, more = {}) => appendFileSync(${JSON.stringify(notes)}, JSON.stringify({ what, pid: process.pid, ...more }) + '\\n');
`,
  'tools/build.mjs': "import { note } from './note.mjs';\nnote('built');\n",
  'tools/broken.mjs': "import { homedir } from 'node:os';\nimport { note } from './note.mjs';\nnote('broke');\nconsole.error('no compiler at ' + homedir() + '/bin/compiler');\nprocess.exit(1);\n",
});

const beneath = (folder) => readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map(Number).filter((pid) => {
  try {
    return `${readlinkSync(`/proc/${pid}/cwd`)}/`.startsWith(`${folder}/`);
  } catch {
    return false;
  }
});
async function emptied(folder, ms, stop = () => {}) {
  const end = Date.now() + ms;
  for (;;) {
    const left = beneath(folder);
    if (!left.length || Date.now() > end) return left;
    left.forEach(stop);
    await new Promise(setImmediate);
  }
}

export function repository(t, files, { onMain = {}, onHead = {} } = {}) {
  if (process.platform !== 'linux') throw Error(`BLOCKED: spark-run.mjs wait runs on Linux, and this machine is ${process.platform}; it is unrun here, never a pass`);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6405-')));
  const home = join(dir, 'home'), checkout = join(home, 'checkout'), temp = join(dir, 'tmp'), table = join(dir, 'table'), runs = join(home, 'runs');
  const box = { dir, home, checkout, table, runs, notes: join(dir, 'notes.jsonl'), queue: join(dir, 'queue'), children: [], changes: new EventEmitter() };
  for (const folder of [home, temp, table, runs, checkout]) mkdirSync(folder);
  const watchers = [dir, table].map((folder) => watch(folder, () => box.changes.emit('change')));
  t.after(async () => {
    const left = await emptied(dir, 30_000, (pid) => { try { process.kill(pid, 'SIGKILL'); } catch {} });
    for (const watcher of watchers) watcher.close();
    if (left.length) throw Error(`processes of the test are left: ${left.join(', ')}`);
    rmSync(dir, { recursive: true, force: true });
  });
  writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n[commit]\n\tgpgsign = false\n');
  writeFileSync(box.queue, '');
  box.env = { ...outside, HOME: home, TMPDIR: temp, DEEP_THROTTLE_TABLE: table, GIT_CONFIG_NOSYSTEM: '1', PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}` };
  box.git = (...args) => execFileSync('git', args, { cwd: checkout, env: box.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (message, changed) => {
    write(checkout, changed);
    box.git('add', '-A');
    box.git('commit', '-q', '-m', message);
    return box.git('rev-parse', 'HEAD');
  };
  box.git('init', '-q', '--bare', '-b', 'main', join(home, 'origin.git'));
  box.git('init', '-q', '-b', 'main');
  box.git('remote', 'add', 'origin', join(home, 'origin.git'));
  cpSync(join(CHECKOUT, 'scripts'), join(checkout, 'scripts'), { recursive: true });
  commit('base', { ...small(box.notes), ...files });
  box.git('checkout', '-q', '-b', BRANCH);
  box.head = commit('the change', { 'changed.txt': 'the change\n', ...onHead });
  box.git('checkout', '-q', 'main');
  box.main = commit('main goes on', { 'landed.txt': 'main goes on\n', ...onMain });
  box.git('push', '-q', '-u', 'origin', 'main', BRANCH);
  box.git('checkout', '-q', BRANCH);
  return box;
}

export function moveBranch(box) {
  const moved = box.git('commit-tree', `${box.head}^{tree}`, '-p', box.head, '-m', 'a later commit');
  box.git('push', '-q', 'origin', `${moved}:refs/heads/${BRANCH}`);
  return moved;
}

export const builds = { name: 'builds', kind: 'build', run: ['npm', 'run', 'build'], bound: 240 };
export const testStep = (name, more = {}) => ({ name, kind: 'test', run: ['node', '--test', `tests/${name}.test.mjs`], bound: 240, needs: ['builds'], noHelpers: 'it reads only files of the small repository', ...more });

export function plan(box, run, steps) {
  const folder = join(box.runs, run);
  mkdirSync(folder);
  writeFileSync(join(folder, 'plan'), JSON.stringify({ pr: null, issue: 6405, branch: BRANCH, head: box.head, main: box.main, session: SESSION, landing: false, diskGB: 1, steps }, null, 2));
  return folder;
}

export const at = (secondsAgo) => new Date(Date.now() - secondsAgo * 1_000).toISOString().replace(/\.\d+Z$/, 'Z');
export const queue = (box, ...lines) => appendFileSync(box.queue, lines.map((line) => `${line}\n`).join(''));
export const ask = (run, secondsAgo) => `ASK ${run} ${at(secondsAgo)} (${SESSION}) one run of the small repository`;
export const go = (run, secondsAgo) => `GO ${run} ${at(secondsAgo)} ${COORDINATOR} go ahead`;

export function start(box, argv) {
  const log = join(box.dir, `output-${box.children.length}`);
  const output = openSync(log, 'a');
  const child = spawn(process.execPath, argv, { cwd: box.checkout, env: box.env, detached: true, stdio: ['ignore', output, output] });
  closeSync(output);
  box.children.push(child);
  child.on('exit', () => box.changes.emit('change'));
  return Object.assign(child, { output: () => readFileSync(log, 'utf8') });
}
export const over = (child) => child.exitCode !== null || child.signalCode !== null;
export const wait = (box, run) => start(box, ['scripts/spark-run.mjs', 'wait', join(box.runs, run), box.queue]);

export const ownLines = (box, run) => readFileSync(box.queue, 'utf8').split('\n').flatMap((line) => {
  const [, word, named, who, text] = line.match(/^(\S+) (\S+) \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ (\S+) ?(.*)$/) ?? [];
  return named === run && who === `(${SESSION})` && ['START', 'RESULT', 'END'].includes(word) ? [{ word, text, line }] : [];
});
export const words = (box, run) => ownLines(box, run).map(({ word }) => word);
export const result = (box, run) => ownLines(box, run).find(({ word }) => word === 'RESULT')?.text ?? '';

export function rows(text, steps) {
  const found = {};
  let from = 0;
  steps.forEach(({ name }, k) => {
    const named = new RegExp(`(?<![\\w-])${name}(?![\\w-])`, 'g');
    named.lastIndex = from;
    const place = named.exec(text)?.index;
    if (place === undefined) return;
    if (k && found[steps[k - 1].name]) found[steps[k - 1].name].end = place;
    const after = text.slice(place + name.length), state = STATE.exec(after);
    from = place + name.length + (state ? state.index + state[0].length : 0);
    found[name] = { state: state?.[0], place, from, end: text.length };
  });
  return Object.fromEntries(Object.entries(found).map(([name, row]) => [name, { state: row.state, place: row.place, after: row.from, numbers: (text.slice(row.from, row.end).match(/\d+(?:\.\d+)?/g) ?? []).map(Number) }]));
}
export function notNamedAsNotRun(box, run, steps, later) {
  const text = result(box, run), found = rows(text, steps);
  const last = steps[steps.findIndex(({ name }) => name === later[0]) - 1].name;
  const saidOfAll = NOT_RUN.test(text.slice(found[last]?.after ?? 0));
  return later.flatMap((name) => {
    if (!found[name]) return [`${name} isn't named`];
    const { state, place, after } = found[name];
    if (NOT_RUN.test(text.slice(place, after)) || ['INCONCLUSIVE', 'BLOCKED'].includes(state)) return [];
    if (state) return [`${name} reads ${state}`];
    return saidOfAll ? [] : [`${name} isn't said to be not run`];
  });
}
export const states = (box, run, steps) => Object.fromEntries(Object.entries(rows(result(box, run), steps)).map(([name, { state }]) => [name, state]));

export const notes = (box, what) => (existsSync(box.notes) ? readFileSync(box.notes, 'utf8') : '').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => !what || entry.what === what);
export const inFolder = (box, run) => beneath(join(box.runs, run));
export const leftInFolder = (box, run) => emptied(join(box.runs, run), 5_000);

export function cloneOf(box, run) {
  const look = (folder, depth) => {
    if (existsSync(join(folder, '.git')) || (existsSync(join(folder, 'HEAD')) && existsSync(join(folder, 'objects')))) return folder;
    if (!depth) return undefined;
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const clone = entry.isDirectory() && look(join(folder, entry.name), depth - 1);
      if (clone) return clone;
    }
    return undefined;
  };
  return look(join(box.runs, run), 3);
}

export function shown(box, child) {
  const text = [`queue:\n${readFileSync(box.queue, 'utf8')}`, `notes:\n${notes(box).map((entry) => JSON.stringify(entry)).join('\n')}`, ...(child ? [`wait: ${over(child) ? `exit ${child.exitCode ?? child.signalCode}` : 'still running'}\n${child.output().slice(-3_000)}`] : [])].join('\n');
  return `\n${text.replaceAll(box.dir, '<sandbox>').replaceAll(homedir(), '~')}`;
}

export async function runThrough(box, run, steps) {
  plan(box, run, steps);
  queue(box, ask(run, 60), go(run, 30));
  const child = wait(box, run);
  await until(box, () => over(child), 10 * MINUTE);
  return child;
}
