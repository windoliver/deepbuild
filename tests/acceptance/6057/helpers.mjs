import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const JOB = join(CHECKOUT, 'scripts', 'main-watch.mjs');
export const LONG = { timeout: 1_800_000 };

const executable = (path, content) => {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
};
const jsonLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

const GH = (folder) => `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const folder = ${JSON.stringify(folder)};
const args = process.argv.slice(2);
appendFileSync(join(folder, 'calls.jsonl'), JSON.stringify({ args }) + '\\n');
const flag = (...names) => { for (const name of names) { const at = args.indexOf(name); if (at >= 0) return args[at + 1]; } return undefined; };
if (args[0] === 'issue' && args[1] === 'create') {
  const counter = join(folder, 'next');
  const number = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) : 9900;
  writeFileSync(counter, String(number + 1));
  const bodyFile = flag('--body-file', '-F');
  const body = flag('--body', '-b') ?? (bodyFile ? readFileSync(bodyFile === '-' ? 0 : bodyFile, 'utf8') : '');
  appendFileSync(join(folder, 'issues.jsonl'), JSON.stringify({ number, title: flag('--title', '-t') ?? '', body }) + '\\n');
  console.log('https://github.com/fixture/watched/issues/' + number);
  process.exit(0);
}
if (args[0] === 'issue' && args[1] === 'list') { console.log('[]'); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'status') { console.log('Logged in to github.com as fixture'); process.exit(0); }
console.error('stand-in gh: no ' + args.join(' '));
process.exit(1);
`;

const AGENT = (log, bin) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ bin: ${JSON.stringify(bin)}, args: process.argv.slice(2) }) + '\\n');
console.log('stand-in agent: I changed nothing');
`;

export function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6057-')));
  const home = join(dir, 'home'), bin = join(dir, 'bin'), gh = join(dir, 'gh'), temp = join(dir, 'tmp'), marks = join(dir, 'marks');
  for (const folder of [home, bin, gh, temp, marks]) mkdirSync(folder);
  writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n[commit]\n\tgpgsign = false\n[init]\n\tdefaultBranch = main\n[core]\n\thooksPath = /dev/null\n');
  writeFileSync(join(gh, 'gh.mjs'), GH(gh));
  executable(join(bin, 'gh'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(gh, 'gh.mjs'))} "$@"\n`);
  for (const name of ['claude', 'codex']) {
    writeFileSync(join(dir, `${name}.mjs`), AGENT(join(dir, 'agents.jsonl'), name));
    executable(join(bin, name), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(dir, `${name}.mjs`))} "$@"\n`);
  }
  executable(join(bin, 'deep'), '#!/bin/sh\nif [ "$1" = lease ] && [ "$2" = -- ]; then shift 2; exec "$@"; fi\necho "stand-in deep: no $*" >&2\nexit 1\n');
  const nowhere = 'http://127.0.0.1:9';
  const env = {
    ...process.env,
    HOME: home, TMPDIR: temp, XDG_CACHE_HOME: join(home, '.cache'), XDG_CONFIG_HOME: join(home, '.config'),
    PATH: `${bin}${delimiter}${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', TZ: 'UTC',
    HTTP_PROXY: nowhere, HTTPS_PROXY: nowhere, http_proxy: nowhere, https_proxy: nowhere, ANTHROPIC_BASE_URL: nowhere, OPENAI_BASE_URL: nowhere,
    npm_config_offline: 'true',
  };
  for (const name of Object.keys(env)) {
    if (/^(DEEP_|CLAUDE|ANTHROPIC_API|OPENAI_API|CODEX_|GH_|GITHUB_)/.test(name) || ['NODE_TEST_CONTEXT', 'NO_PROXY', 'no_proxy', 'NODE_OPTIONS', 'CARGO_TARGET_DIR', 'AI_AGENT'].includes(name)) delete env[name];
  }
  const box = { dir, home, env, gh, marks, children: [] };
  t.after(() => {
    for (const child of box.children) if (child.exitCode === null && child.signalCode === null) stopGroup(child);
    rmSync(dir, { recursive: true, force: true });
  });
  return box;
}

export function stopGroup(child) {
  try { process.kill(-child.pid, 'SIGKILL'); } catch {}
}

export function launch(box, argv, cwd) {
  const child = spawn(argv[0], argv.slice(1), { cwd, env: box.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.children.push(child);
  let stdout = '', stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.done = new Promise((resolve) => child.on('close', (status, signal) => resolve({ status, signal, stdout, stderr })));
  return child;
}

export function ended(child, ms) {
  const stop = setTimeout(() => stopGroup(child), ms); // deadline: stops a tick that never ends, so its test fails at an assertion
  return child.done.finally(() => clearTimeout(stop));
}

export function fileOrEnd(path, child, ms) {
  return new Promise((resolve) => {
    const finish = (what) => {
      watcher.close();
      clearTimeout(stop);
      resolve(what);
    };
    const watcher = watch(dirname(path), () => { if (existsSync(path)) finish('file'); });
    const stop = setTimeout(() => finish('neither'), ms); // deadline: bounds the wait for the marker or the tick's end
    child.done.then(() => finish('ended'));
    if (existsSync(path)) finish('file');
  });
}

export const show = (run) => `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}\nstdout:\n${run.stdout.slice(-8000)}\nstderr:\n${run.stderr.slice(-3000)}`;

const write = (cwd, files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
};
const gitIn = (box, cwd) => (...args) => execFileSync('git', args, { cwd, env: box.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const lanesShim = () => `export * from ${JSON.stringify(pathToFileURL(join(CHECKOUT, 'scripts', 'lanes.mjs')).href)};
export const checks = [
  { name: 'unit', commands: [[process.execPath, '--test', 'tests/*.test.mjs']], fix: 'Repair the behavior named by the failing test.' },
];
`;

export const knownEmpty = `${JSON.stringify({ failures: {}, lint: {}, lintIssues: {}, timing: [], timingIssues: {}, skips: [] }, null, 2)}\n`;

export function marksOf(box) {
  return { runs: join(box.marks, 'runs.log'), hang: join(box.marks, 'hang'), hung: join(box.marks, 'hung'), builds: join(box.marks, 'builds.log') };
}

export function behaviourModule(box) {
  const { runs, hang, hung } = marksOf(box);
  return `import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const RUNS = ${JSON.stringify(runs)}, HANG = ${JSON.stringify(hang)}, HUNG = ${JSON.stringify(hung)};
export async function failsFirstThenPasses(name, message) {
  const before = existsSync(RUNS) ? readFileSync(RUNS, 'utf8').split('\\n').filter(Boolean) : [];
  appendFileSync(RUNS, name + '\\n');
  if (!before.includes(name)) throw new Error(message);
  const rerunOthers = before.filter((one) => one !== name && before.filter((same) => same === one).length >= 2);
  if (!existsSync(HANG) || !rerunOthers.length) return;
  writeFileSync(HUNG, name);
  while (existsSync(HANG)) await new Promise((done) => setTimeout(done, 200));
  throw new Error('stopped while hanging');
}
`;
}

export const testFile = (name, message) => `import { test } from 'node:test';
import { failsFirstThenPasses } from './behaviour.mjs';
test(${JSON.stringify(name)}, () => failsFirstThenPasses(${JSON.stringify(name)}, ${JSON.stringify(message)}));
`;

export function buildCounter(box) {
  const { builds } = marksOf(box);
  return {
    'package.json': `${JSON.stringify({ name: 'fixture-watched', private: true, workspaces: ['pkgs/a'] }, null, 2)}\n`,
    'package-lock.json': `${JSON.stringify({ name: 'fixture-watched', lockfileVersion: 3, requires: true, packages: { '': { name: 'fixture-watched', workspaces: ['pkgs/a'] }, 'node_modules/fixture-a': { resolved: 'pkgs/a', link: true }, 'pkgs/a': { name: 'fixture-a', version: '1.0.0' } } }, null, 2)}\n`,
    'pkgs/a/package.json': `${JSON.stringify({ name: 'fixture-a', version: '1.0.0', scripts: { build: 'node build.mjs' } }, null, 2)}\n`,
    'pkgs/a/build.mjs': `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(builds)}, 'build\\n');\n`,
  };
}

export function watched(box, files) {
  const origin = join(box.dir, 'origin.git'), work = join(box.dir, 'work'), clone = join(box.dir, 'clone');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin], { env: box.env });
  mkdirSync(work);
  cpSync(join(CHECKOUT, 'scripts'), join(work, 'scripts'), { recursive: true });
  write(work, { 'scripts/known-failures.json': knownEmpty, 'scripts/lanes.mjs': lanesShim(), 'tests/behaviour.mjs': behaviourModule(box), ...files, 'README.md': 'The repository the main watch of #6057 watches.\n' });
  const git = gitIn(box, work);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'r0: the watched repository');
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'main');
  gitIn(box, box.dir)('clone', '-q', origin, clone);
  return { origin, work, clone };
}

export const startTick = (box, fx) => launch(box, [process.execPath, JOB, 'tick'], fx.clone);

export const issuesFiled = (box) => jsonLines(join(box.gh, 'issues.jsonl'));
export const linesOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

export function savedState(box) {
  const folder = join(box.home, '.deepbuild', 'main-watch');
  const files = existsSync(folder) ? readdirSync(folder).filter((name) => /^[0-9a-f]{16}\.json$/.test(name)) : [];
  if (files.length !== 1) return { file: null, state: null, files };
  try {
    return { file: files[0], state: JSON.parse(readFileSync(join(folder, files[0]), 'utf8')), files };
  } catch {
    return { file: files[0], state: null, files };
  }
}
