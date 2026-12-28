import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC1 = '#1689.00dadc56';
export const AC2 = '#1689.a9974a50';
export const RATCHET = 'tests/agent-name-branches.test.mjs';
export const HUB_SRC = 'packages/hub/src';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

export const PLANTED = "const zorvanthicRoute = (meta: { agent: string }) => meta.agent === 'codex';";

export function ratchetCopy(t) {
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1689-')));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(join(CHECKOUT, HUB_SRC), join(copy, HUB_SRC), { recursive: true });
  mkdirSync(join(copy, 'tests'));
  for (const name of readdirSync(join(CHECKOUT, 'tests'))) {
    if (name.startsWith('agent-name-branches')) copyFileSync(join(CHECKOUT, 'tests', name), join(copy, 'tests', name));
  }
  return copy;
}

export function plantAtEnd(copy, file) {
  const path = join(copy, file);
  const held = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const lines = held === '' ? [] : held.replace(/\n$/, '').split('\n');
  writeFileSync(path, [...lines, PLANTED, ''].join('\n'));
  return lines.length + 1;
}

export function runRatchet(copy) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', join(copy, RATCHET)], { cwd: copy, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return { status: r.status, out, lines: out.split('\n') };
}

export const shownRun = (r, copy, last = 40) => `exit ${r.status}\n${r.lines.slice(-last).join('\n')}`.replaceAll(copy, '<copy>').replaceAll(CHECKOUT, '<checkout>/');

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_)/;

export const FAKES = { answers: 'zorvanthic', quiet: 'quorvelline' };
export const COMMAND = 'npm run lint';
const CALL = { tool_name: 'Bash', tool_input: { command: COMMAND, description: 'Lint the package' } };
export const EMPTY = { v: 1, exit: 0, stdout: '', stderr: '' };

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const claude = JSON.parse(readFileSync(join(CHECKOUT, 'adapters/claude-code.facts.json'), 'utf8'));
  for (const name of Object.values(FAKES)) {
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...claude, agent: name }, null, 2)}\n`);
    copyFileSync(join(FIXTURES, `${name}.parts.mjs`), join(folder, `${name}.parts.mjs`));
  }
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { lint: 'node -e 0' } }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const work = join(home, 'work');
  gitRepo(work, home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000);
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()),
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  const { ulid } = await import(join(CHECKOUT, 'packages/hub/dist/wire.js'));
  return { home, root, work, env, ulid, stderr: () => stderr };
}

export function hook(hub, agent, event, payload) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, raw: got, timedOut: true }); }, 60_000);
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (got.split('\n').length === 2) sock.write(line);
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };
      resolve({ ack: lines[1] === undefined ? null : parse(lines[1]), reply: lines[2] === undefined ? null : parse(lines[2]), raw: got });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

export function session(hub, id) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...extra });
}

function deep(hub, args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: hub.work, env: hub.env, encoding: 'utf8', timeout: 120_000 });
}

export async function untilPrompt(hub, agent, id) {
  const s = session(hub, id);
  await hook(hub, agent, 'SessionStart', s('SessionStart', { source: 'startup' }));
  await hook(hub, agent, 'UserPromptSubmit', s('UserPromptSubmit', { prompt: 'lint the package', prompt_id: `p-${id}` }));
  await hook(hub, agent, 'PreToolUse', s('PreToolUse', { ...CALL, prompt_id: `p-${id}`, tool_use_id: `toolu_${id.slice(0, 8)}` }));
  const asked = await hook(hub, agent, 'PermissionRequest', s('PermissionRequest', { ...CALL, prompt_id: `p-${id}`, permission_suggestions: [] }));
  return { ...asked, at: Date.now(), s };
}

export async function savedDecision(hub) {
  const id = 'aaaaaaaa-1689-4000-8000-000000000001';
  const first = await untilPrompt(hub, 'claude-code', id);
  if (JSON.stringify(first.reply) !== JSON.stringify(EMPTY)) throw Error(`BLOCKED: Claude Code's first prompt for \`${COMMAND}\`, with no decision saved, was answered ${JSON.stringify(first.reply)}, so no decision could be offered back`);
  await hook(hub, 'claude-code', 'PostToolUse', first.s('PostToolUse', { ...CALL, prompt_id: `p-${id}`, tool_use_id: `toolu_${id.slice(0, 8)}`, tool_response: { stdout: '', stderr: '', interrupted: false } }));
  let offer;
  for (let tries = 0; tries < 40 && !offer; tries++) {
    offer = /offer:[0-9A-Za-z]+/.exec(deep(hub, ['inbox']).stdout ?? '')?.[0];
    if (!offer) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!offer) throw Error(`BLOCKED: deep inbox offered no decision for \`${COMMAND}\` after Claude Code ran it`);
  const saved = deep(hub, ['inbox', 'save', offer]);
  if (saved.status !== 0) throw Error(`BLOCKED: deep inbox save ${offer} exited ${saved.status}: ${saved.stderr}`);
  return offer;
}

export const stdoutOf = (reply) => {
  if (!reply || typeof reply !== 'object' || typeof reply.stdout !== 'string' || reply.stdout === '') return null;
  try { return JSON.parse(reply.stdout); } catch { return reply.stdout; }
};
export const said = (asked) => JSON.stringify({ ack: asked.ack, reply: asked.reply });
