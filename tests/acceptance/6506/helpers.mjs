import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TREE = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const MINUTE = 60_000, ISSUE = 47, BRANCH = 'claude/i47-small', SESSION = 'suite-6506';
const OF_THE_TEST_RUN = /^(?:DEEP_|GIT_|XDG_|npm_|NODE_TEST_CONTEXT$|NODE_OPTIONS$)/;
export const LIMIT = { timeout: 10 * MINUTE };
export const LAST_HOUR_OF_THE_RULE = '2027-01-31T23:00:00Z';
const MIDDLE_OF_JANUARY = '2027-01-15T12:00:00Z';

const CLOCK = `import childProcess from 'node:child_process';
import { readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const { spawn } = childProcess, real = Date.now, ahead = new URL('./ahead', import.meta.url);
const now = () => real() + Number(readFileSync(ahead, 'utf8'));
Date.now = now;
globalThis.Date = new Proxy(Date, { construct: (date, given, made) => Reflect.construct(date, given.length ? given : [now()], made) });
globalThis.setTimeout = new Proxy(setTimeout, {
  apply(later, self, [act, ms, ...given]) {
    if (!(ms >= 60_000)) return Reflect.apply(later, self, [act, ms, ...given]);
    const due = now() + ms, look = setInterval(() => {
      if (now() < due) return;
      clearInterval(look);
      act(...given);
    }, 50);
    return look;
  },
});
childProcess.spawn = (program, args, options) => spawn(program, args, options?.env ? { ...options, env: { ...options.env, NODE_OPTIONS: process.env.NODE_OPTIONS } } : options);
syncBuiltinESMExports();
`;
const notesIn = (dir) => `import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
const folder = ${JSON.stringify(`${dir}/`)}, ahead = folder + 'ahead';
export const note = (what) => appendFileSync(folder + 'notes', what + '\\n');
export const spend = (seconds) => {
  writeFileSync(ahead + '.new', String(Number(readFileSync(ahead, 'utf8')) + seconds * 1_000));
  renameSync(ahead + '.new', ahead);
};
export const aSecond = () => new Promise((done) => setTimeout(done, 1_000));
export const untilStopped = () => setInterval(() => {}, 1_000);
`;

function wrongPrograms(count) {
  const names = Array.from({ length: count - 5 }, (_, k) => `wrong-${k + 1}`), inBothSuites = names.slice(0, 5), underTwoCriteria = names.slice(0, 3);
  const lines = JSON.stringify({ 'scripts/small.mjs': [{ find: ['right'], wrong: ['wrong'] }] });
  const folders = (suite, listed) => Object.fromEntries(listed.map((name) => [`tests/acceptance/${suite}/twins/${name}/lines.json`, lines]));
  return {
    [`tests/acceptance/${ISSUE}/twins.json`]: JSON.stringify({ [`#${ISSUE}.0a0a0a0a`]: names, [`#${ISSUE}.0b0b0b0b`]: underTwoCriteria }),
    [`tests/acceptance/${ISSUE}-redraft/twins.json`]: JSON.stringify({ [`#${ISSUE}.0a0a0a0a`]: inBothSuites }),
    [`tests/acceptance/${ISSUE}0/twins.json`]: JSON.stringify({ [`#${ISSUE}0.0c0c0c0c`]: names }),
    [`tests/acceptance/${ISSUE}/twins/words/plain.txt`]: 'a fixture that no twins.json names\n',
    ...folders(ISSUE, names), ...folders(`${ISSUE}-redraft`, inBothSuites), ...folders(`${ISSUE}0`, names),
  };
}

const write = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
const setClock = (box, at) => writeFileSync(join(box.dir, 'ahead'), String(Date.parse(at) - Date.now()));

export function repository(t, listed, { listedAtHead = listed, onHead = {} } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6506-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const home = join(dir, 'home'), checkout = join(home, 'checkout'), box = { dir, checkout, runs: join(home, 'runs'), queue: join(dir, 'queue') };
  for (const folder of [home, checkout, box.runs, join(dir, 'tmp'), join(dir, 'table')]) mkdirSync(folder);
  write(dir, { 'clock.mjs': CLOCK, queue: '', 'home/.gitconfig': '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n[commit]\n\tgpgsign = false\n' });
  box.env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !OF_THE_TEST_RUN.test(name))),
    HOME: home, TMPDIR: join(dir, 'tmp'), DEEP_THROTTLE_TABLE: join(dir, 'table'), GIT_CONFIG_NOSYSTEM: '1',
    PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`, NODE_OPTIONS: `--import=${pathToFileURL(join(dir, 'clock.mjs')).href}`,
  };
  const git = (...args) => execFileSync('git', args, { cwd: checkout, env: box.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (message, files) => {
    write(checkout, files);
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '--bare', '-b', 'main', join(home, 'origin.git'));
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', join(home, 'origin.git'));
  cpSync(join(TREE, 'scripts'), join(checkout, 'scripts'), { recursive: true });
  box.main = commit('main', wrongPrograms(listed));
  git('checkout', '-q', '-b', BRANCH);
  box.head = commit('the change', { ...wrongPrograms(listedAtHead), 'tools/notes.mjs': notesIn(dir), 'scripts/builds.mjs': "import { note } from '../tools/notes.mjs';\nnote('builds');\n", ...onHead });
  git('checkout', '-q', 'main');
  git('push', '-q', 'origin', 'main', BRANCH);
  return box;
}

export const builds = { name: 'builds', kind: 'build', run: ['node', 'scripts/builds.mjs'], bound: 240 };
export const reading = (name, kind, run, bound) => ({ name, kind, run, bound, needs: ['builds'], noHelpers: 'it reads only files of the small repository' });
export const proof = (bound) => reading('proof', 'lane', ['node', 'scripts/proof.mjs', 'before', 'trace'], bound);

const shown = (box, ran) => `\nexit ${ran.status ?? ran.signal}\n${ran.stdout}${ran.stderr}`.replaceAll(box.dir, '<sandbox>').replaceAll(homedir(), '~').slice(0, 4_000);
function sparkRun(box, verb, name, steps, more, minutes) {
  const folder = join(box.runs, name);
  write(folder, { plan: JSON.stringify({ pr: null, issue: ISSUE, branch: BRANCH, head: box.head, main: box.main, session: SESSION, landing: true, diskGB: 1, steps, ...more }, null, 2), [`issues/${ISSUE}.md`]: 'the small issue\n' });
  return spawnSync(process.execPath, ['scripts/spark-run.mjs', verb, folder, ...(verb === 'wait' ? [box.queue] : [])], { cwd: box.checkout, env: box.env, encoding: 'utf8', timeout: minutes * MINUTE });
}

export function check(box, bound, { clock = LAST_HOUR_OF_THE_RULE, more = {} } = {}) {
  setClock(box, clock);
  const ran = sparkRun(box, 'check', 'i47check', [builds, proof(bound)], more, 2);
  return { status: ran.status, refusals: ran.stdout.split('\n').filter((line) => line.startsWith('REFUSED ')), shown: shown(box, ran) };
}
export const taken = ({ status, refusals }) => status === 0 && !refusals.length;
export const refusedNaming = ({ status, refusals }, ...words) => status === 2 && refusals.some((line) => words.every((word) => new RegExp(`\\b(?:${word})\\b`).test(line)));

export function repositoryForRuns(t, listed, more) {
  if (process.platform !== 'linux') throw Error(`BLOCKED: spark-run.mjs wait runs on Linux, and this machine is ${process.platform}; it is unrun here, never a pass`);
  return repository(t, listed, more);
}
export function runThrough(box, name, steps) {
  setClock(box, MIDDLE_OF_JANUARY);
  appendFileSync(box.queue, `ASK ${name} 2027-01-15T11:58:00Z (${SESSION}) one run of the small repository\nGO ${name} 2027-01-15T11:59:00Z coord-test-runs go ahead\n`);
  const ran = sparkRun(box, 'wait', name, steps, {}, 8), queue = readFileSync(box.queue, 'utf8'), notes = existsSync(join(box.dir, 'notes')) ? readFileSync(join(box.dir, 'notes'), 'utf8') : '';
  const result = queue.split('\n').find((line) => line.startsWith(`RESULT ${name} `)) ?? '';
  const stateOf = (step) => result.match(new RegExp(`(?<![\\w-])${step} (PASS|RED|FAIL|INCONCLUSIVE|BLOCKED|INVALID)\\b`))?.[1] ?? 'no state';
  return { result, state: result.match(/\) ([A-Z]+),/)?.[1] ?? 'no state', states: Object.fromEntries(steps.map((step) => [step.name, stateOf(step.name)])), notes: notes.split('\n').filter(Boolean), shown: shown(box, { ...ran, stdout: `queue:\n${queue}\nnotes:\n${notes}\nwait:\n${ran.stdout}` }) };
}
