import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const RUN_MS = 120_000;
export const TEST = { timeout: 3 * RUN_MS }; // deadline: a test that hangs fails rather than stalls the suite
export const SPAN = ['--since', '2025-04-14', '--until', '2025-04-14'];
export const BLUE = '~/work/blue';
export const GREEN = '~/work/green';
export const PR = { number: 9301, issue: 9201, title: 'Count the blue lanes', body: 'Closes #9201', headRefName: 'issue-9201-blue-lanes', mergedAt: '2025-04-14T12:10:00Z' };
const SESSION = '50320000-0000-4000-8000-000000000001';
const MODEL = 'claude-haiku-5-5';
const VERSION = '2.1.308';

export const noon = (minute, second = 0) => new Date(Date.UTC(2025, 3, 14, 12, minute, second)).toISOString();
const text = (rows) => `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`;
const put = (path, content) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); };

const made = [];
export function cleanup() {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function sandbox() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5032-')));
  made.push(dir);
  const home = join(dir, 'home'), bin = join(dir, 'bin'), temp = join(dir, 'tmp');
  for (const folder of [home, bin, temp]) mkdirSync(folder, { recursive: true });
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), TMPDIR: temp,
    CLAUDE_CONFIG_DIR: join(home, '.claude'), GH_CONFIG_DIR: join(home, '.config', 'gh'), PATH: `${bin}${delimiter}${process.env.PATH}`, TZ: 'UTC', NO_COLOR: '1',
  };
  for (const name of Object.keys(env)) if (/^(?:GIT_|GITHUB_|GH_(?!CONFIG_DIR$)|DEEP_)/.test(name) || ['NODE_TEST_CONTEXT', 'FORCE_COLOR'].includes(name)) delete env[name];
  return { dir, home, bin, env };
}

function gitInit(folder, env, origin) {
  mkdirSync(folder, { recursive: true });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: folder, env, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  if (origin) git('remote', 'add', 'origin', origin);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'fixture');
}

const said = (run, dir) => `\`${run.command}\` exit ${run.status ?? `by ${run.signal}`}\nstdout:\n${run.stdout.slice(-3000)}\nstderr:\n${run.stderr.slice(-3000)}`.split(dir).join('<sandbox>');

export function throttleGranted() {
  const box = sandbox();
  const checkout = join(box.home, 'work', 'blue');
  cpSync(join(CHECKOUT, 'scripts'), join(checkout, 'scripts'), { recursive: true });
  put(join(checkout, 'docs', 'notes', 'lanes.md'), 'Blue lanes.\n');
  gitInit(checkout, box.env);
  const table = join(box.home, '.deepbuild', 'throttle');
  mkdirSync(table, { recursive: true });
  const env = { ...box.env, DEEP_THROTTLE_TABLE: table };
  const cwd = join(checkout, 'docs', 'notes');
  const result = spawnSync(process.execPath, [join(checkout, 'scripts', 'throttle.mjs'), 'build', '--', 'true'], { cwd, env, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL' }); // deadline: a hung throttle reads as a failure, not a stuck suite
  const run = { command: 'node scripts/throttle.mjs build -- true (from ~/work/blue/docs/notes)', status: result.status, signal: result.signal, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
  const log = existsSync(join(table, 'log')) ? readFileSync(join(table, 'log'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { run, log, said: said(run, box.dir), shown: JSON.stringify(log).split(box.home).join('<home>') };
}

const GH = `import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] !== 'pr' || args[1] !== 'list' || !args.includes('--json')) { console.error('stand-in gh answers gh pr list --json alone'); process.exit(1); }
const fields = args[args.indexOf('--json') + 1].split(',');
const prs = JSON.parse(readFileSync(new URL('prs.json', import.meta.url), 'utf8'));
console.log(JSON.stringify(prs.map((pr) => Object.fromEntries(fields.map((field) => [field, pr[field] ?? null])))));
`;

function sessionRows(cwd, job) {
  const rows = [];
  let parent = null, n = 0;
  const row = (value, at) => {
    const uuid = `50320000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
    rows.push({ parentUuid: parent, isSidechain: false, ...value, uuid, timestamp: at, userType: 'external', entrypoint: 'cli', cwd, sessionId: SESSION, version: VERSION, gitBranch: PR.headRefName });
    parent = uuid;
  };
  const assistant = (content, stop) => ({ type: 'assistant', message: { model: MODEL, id: `msg_5032${String(n).padStart(4, '0')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 3, output_tokens: 12 } } });
  row({ promptId: 'p1', type: 'user', message: { role: 'user', content: 'Take issue 9201: count the blue lanes, and open a PR.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' }, noon(0));
  const command = 'node scripts/throttle.mjs build -- cargo build';
  if (job === 'call') {
    row(assistant([{ type: 'tool_use', id: 'toolu_5032call', name: 'Bash', input: { command, description: 'Build' } }], 'tool_use'), noon(0));
    row({ promptId: 'p1', type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_5032call', content: 'built' }] }, toolUseResult: { stdout: 'built', stderr: '', interrupted: false, isImage: false } }, noon(10));
  } else {
    row(assistant([{ type: 'tool_use', id: 'toolu_5032bg', name: 'Bash', input: { command, description: 'Build', run_in_background: true } }], 'tool_use'), noon(0));
    row({ promptId: 'p1', type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_5032bg', content: 'Command running in background with ID: bg5032blue' }] }, toolUseResult: { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: 'bg5032blue' } }, noon(0));
    row(assistant([{ type: 'text', text: 'The build runs in the background; I will read it when it ends.' }], 'end_turn'), noon(0));
    row({ promptId: 'p2', type: 'user', message: { role: 'user', content: '<task-notification>\n<task-id>bg5032blue</task-id>\n<tool-use-id>toolu_5032bg</tool-use-id>\n<status>completed</status>\n<summary>Build finished</summary>\n</task-notification>' }, isMeta: true, promptSource: 'system', origin: { kind: 'task-notification', producer: 'session-task' }, turnOrigin: 'task_notification' }, noon(10));
  }
  rows.push({ type: 'pr-link', sessionId: SESSION, prNumber: PR.number, prUrl: `https://github.com/windoliver/deepbuild/pull/${PR.number}`, prRepository: 'windoliver/deepbuild', timestamp: noon(10) });
  return rows;
}

export const granted = (minute, waitedMs, pid, checkout) => ({ at: noon(minute), event: 'granted', class: 'build', grant: 'top-level', id: `5032grant${pid}`, pid, index: 1, load: 3.5, cores: 18, wait: 30, waited: waitedMs, run: true, ...checkout && { checkout } });
export const turn = (minute, waitedMs, pid, checkout) => ({ at: noon(minute), event: 'turn', id: `5032turn${pid}`, run: `5032grant${pid}`, pid, waited: waitedMs, ...checkout && { checkout } });
export const timedOut = (minute, waitedMs, pid, checkout) => ({ at: noon(minute), event: 'timeout', class: 'build', id: `5032ask${pid}`, pid, wait: 30, waited: waitedMs, ...checkout && { checkout } });

export function issueFixture({ job, log }) {
  const box = sandbox();
  const tree = join(box.dir, 'tree');
  cpSync(join(CHECKOUT, 'scripts'), join(tree, 'scripts'), { recursive: true });
  cpSync(join(CHECKOUT, 'adapters'), join(tree, 'adapters'), { recursive: true });
  gitInit(tree, box.env, 'https://github.com/windoliver/deepbuild.git');
  const blue = join(box.home, 'work', 'blue'), green = join(box.home, 'work', 'green');
  put(join(blue, 'lanes.md'), 'Blue lanes.\n');
  put(join(green, 'lanes.md'), 'Green lanes.\n');
  gitInit(blue, box.env);
  gitInit(green, box.env);
  put(join(box.home, '.claude', 'projects', blue.replace(/[^A-Za-z0-9]/g, '-'), `${SESSION}.jsonl`), text(sessionRows(blue, job)));
  put(join(box.home, '.deepbuild', 'throttle', 'log'), text(log));
  put(join(box.dir, 'gh', 'prs.json'), JSON.stringify([{ ...PR, state: 'MERGED' }]));
  put(join(box.dir, 'gh', 'gh.mjs'), GH);
  put(join(box.bin, 'gh'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(box.dir, 'gh', 'gh.mjs'))} "$@"\n`);
  chmodSync(join(box.bin, 'gh'), 0o755);
  return { ...box, tree };
}

export function issueTime(fx, args) {
  const result = spawnSync(process.execPath, ['scripts/issue-time.mjs', ...args], { cwd: fx.tree, env: fx.env, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 26 }); // deadline: a hung reader reads as a failure, not a stuck suite
  const run = { command: `node scripts/issue-time.mjs ${args.join(' ')}`, status: result.status, signal: result.signal, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
  return { ...run, said: said(run, fx.dir) };
}

export function causesOf(fx) {
  const run = issueTime(fx, [...SPAN, '--json']);
  let json;
  try { json = JSON.parse(run.stdout); } catch {}
  assert.ok(json && Array.isArray(json.issues), `with --json the reader prints one object with an \`issues\` list, and this output is not one\n${run.said}`);
  const rows = json.issues.filter((row) => Number(String(row?.pr).replace('#', '')) === PR.number);
  assert.equal(rows.length, 1, `PR #${PR.number} has ${rows.length} rows in \`issues\`, not one\n${run.said}`);
  return { causes: rows[0].causes ?? {}, row: rows[0], said: run.said };
}
