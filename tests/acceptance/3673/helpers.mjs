import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { knownText } from '../../../scripts/known-lists.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;
export const CAP = 20 * 60_000;
export const ISSUE = '#3673';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_')) delete process.env[key];

const made = [];
let home;
export function tempDir(name = 'x') {
  if (!home) {
    home = realpathSync(mkdtempSync('/tmp/dh3673-home-'));
    made.push(home);
  }
  const dir = realpathSync(mkdtempSync(`/tmp/dh3673-${name}-`));
  made.push(dir);
  return dir;
}
const homeDir = () => {
  tempDir('h');
  return home;
};

const children = new Set();
const running = (child) => child.exitCode === null && child.signalCode === null;
const kill = (pid, name) => {
  try {
    process.kill(pid, name);
    return true;
  } catch {
    return false;
  }
};
const signal = (child, name) => kill(-child.pid, name) || kill(child.pid, name);
async function stop(child) {
  if (!running(child)) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  signal(child, 'SIGTERM');
  let timer;
  // deadline: a child that ignores SIGTERM for 10 s is killed by its process group, so cleanup never hangs.
  const late = new Promise((resolve) => { timer = setTimeout(resolve, 10_000); });
  await Promise.race([exited, late]);
  clearTimeout(timer);
  if (running(child)) signal(child, 'SIGKILL');
}
export const track = (child) => children.add(child);
after(async () => {
  await Promise.all([...children].map(stop));
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export const childEnv = (extra = {}) => {
  const env = { ...process.env, HOME: homeDir(), LC_ALL: 'C', ...extra };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return env;
};

export function run(command, args, { cwd = REPO, env = {}, ms = CAP - 30_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    track(child);
    let stdout = '';
    let stderr = '';
    let late = false;
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    // deadline: a command that hangs past the file's 20-minute cap is killed by its PID, so the test fails naming it.
    const timer = setTimeout(() => {
      late = true;
      signal(child, 'SIGKILL');
    }, ms);
    child.once('error', (error) => {
      clearTimeout(timer);
      children.delete(child);
      resolve({ code: null, stdout, stderr: `${stderr}${error.message}`, late, command: [command, ...args].join(' ') });
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      children.delete(child);
      resolve({ code, signal, stdout, stderr, late, command: [command, ...args].join(' ') });
    });
  });
}

export const tail = (text, n = 6000) => (text.length > n ? `…${text.slice(-n)}` : text);
export const shown = (r) => `\`${r.command}\` exited ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.late ? ' after its deadline' : ''}\n--- stdout\n${tail(r.stdout)}\n--- stderr\n${tail(r.stderr)}`;

export const cargo = (args, ms) => {
  if (!args.includes('--locked')) throw Error(`cargo ${args.join(' ')} runs without --locked`);
  return run('cargo', args, ms ? { ms } : {});
};
export const node = (args, options) => run(NODE, args, options);

export function vitest(files) {
  const out = join(tempDir('vitest'), 'report.json');
  return run(NODE, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', ...files, '--reporter=json', `--outputFile=${out}`]).then((ran) => {
    let tests = [];
    if (existsSync(out)) {
      const report = JSON.parse(readFileSync(out, 'utf8'));
      tests = report.testResults.flatMap((file) => file.assertionResults.map((a) => ({
        file: file.name.startsWith(REPO) ? file.name.slice(REPO.length) : file.name,
        name: [...a.ancestorTitles, a.title].join(' › '),
        status: a.status,
        error: (a.failureMessages ?? []).join('\n').slice(0, 1500),
      })));
    }
    return { ...ran, tests };
  });
}

const REPORTER = `export default async function* (source) {
  for await (const e of source) {
    if (e.type !== 'test:pass' && e.type !== 'test:fail') continue;
    const d = e.data;
    if (d.details?.type === 'suite') continue;
    const error = e.type === 'test:fail' ? String(d.details?.error?.cause?.message ?? d.details?.error?.message ?? d.details?.error).slice(0, 1500) : null;
    yield JSON.stringify({ type: e.type, name: d.name, nesting: d.nesting, file: d.file ?? null, skip: Boolean(d.skip), todo: Boolean(d.todo), error }) + '\\n';
  }
}
`;
export function nodeTests(files) {
  const dir = tempDir('nodetest');
  const reporter = join(dir, 'reporter.mjs');
  writeFileSync(reporter, REPORTER);
  const out = join(dir, 'report.jsonl');
  return run(NODE, ['--test', '--test-concurrency=1', `--test-reporter=${reporter}`, `--test-reporter-destination=${out}`, ...files]).then((ran) => {
    const lines = existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const tests = lines.filter((l) => l.nesting === 0).map((l) => ({
      file: l.file ? (l.file.startsWith(REPO) ? l.file.slice(REPO.length) : l.file) : null,
      name: l.name,
      status: l.skip || l.todo ? 'skipped' : l.type === 'test:pass' ? 'passed' : 'failed',
      error: l.error,
    }));
    return { ...ran, tests };
  });
}

export const knownFailures = () => JSON.parse(knownText(join(REPO, 'scripts/known-failures.json')));

export const listed = (tests) => tests.map((t) => `  ${t.status} ${t.file} › ${t.name}${t.error ? `\n      ${t.error.split('\n').slice(0, 4).join('\n      ')}` : ''}`).join('\n');
