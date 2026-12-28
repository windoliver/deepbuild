import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_)/;

const unreadWay = (facts) => ({
  ...facts,
  toolLoading: {
    ...facts.toolLoading,
    entries: [{ versions: facts.versions, way: 'unread', instructionsCutChars: null, mark: null, source: 'not read: a test fake whose facts read no way its client loads MCP tools' }],
  },
});

export const FAKES = {
  codexCopy: { name: 'talvirense', facts: 'codex.facts.json', edit: (f) => f },
  piCopy: { name: 'murenthal', facts: 'pi.facts.json', edit: (f) => f },
  claudeCopy: { name: 'velquorin', facts: 'claude-code.facts.json', edit: (f) => f },
  claudeUnread: { name: 'dravenholt', facts: 'claude-code.facts.json', edit: unreadWay },
};
export const RULE = 'Keep app components under 200 lines (b7e1c0de)';
export const RULE_FILE = '.github/instructions/app.instructions.md';
export const TOUCHED = 'packages/app/src/x.ts';

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const { name, facts, edit } of Object.values(FAKES)) {
    const shipped = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', facts), 'utf8'));
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...edit(shipped), agent: name }, null, 2)}\n`);
    writeFileSync(join(folder, `${name}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${name}.parts.mjs`)).href)};\n`);
  }
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(join(dir, 'packages/app/src'), { recursive: true });
  mkdirSync(join(dir, '.github/instructions'), { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  writeFileSync(join(dir, RULE_FILE), `---\napplyTo: "packages/app/**"\n---\n\n- ${RULE}\n`);
  writeFileSync(join(dir, TOUCHED), 'export const x = 1;\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

function claudeConfig(home) {
  const servers = { deepbuild: { type: 'stdio', command: process.execPath, args: ['-e', ''], env: {} } };
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689l-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const work = join(home, 'work');
  gitRepo(work, home);
  claudeConfig(home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM for 30 s is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()), // deadline: a hub not ready in 30 s is BLOCKED, not waited on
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
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, raw: got, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers is read as no reply after 60 s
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

const SHAPES = {
  claude: { start: 'SessionStart', call: 'PreToolUse', more: () => ({}) },
  codex: { start: 'SessionStart', call: 'PreToolUse', more: (id) => ({ model: 'gpt-test', permission_mode: 'default', turn_id: `turn-${id.slice(0, 8)}` }) },
  pi: { start: 'session_start', call: 'tool_call', more: () => ({}) },
};

function sessionOf(hub, id, shape, extra) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  const { more } = SHAPES[shape];
  return (event, fields = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...more(id), ...extra, ...fields });
}

export async function started(hub, agent, id, { shape = 'claude', extra = {} } = {}) {
  const s = sessionOf(hub, id, shape, extra);
  return hook(hub, agent, SHAPES[shape].start, s(SHAPES[shape].start, { source: 'startup' }));
}

export async function readInScope(hub, agent, id, { shape = 'claude', extra = {} } = {}) {
  const s = sessionOf(hub, id, shape, extra);
  const { start, call } = SHAPES[shape];
  await hook(hub, agent, start, s(start, { source: 'startup' }));
  return hook(hub, agent, call, s(call, { tool_name: 'Read', tool_input: { file_path: join(hub.work, TOUCHED) }, tool_use_id: `toolu_${id.slice(0, 8)}` }));
}

export function contextOf(reply) {
  if (!reply || typeof reply !== 'object' || typeof reply.stdout !== 'string' || reply.stdout === '') return undefined;
  try {
    const said = JSON.parse(reply.stdout)?.hookSpecificOutput;
    return said && typeof said === 'object' ? said : undefined;
  } catch { return undefined; }
}
export const noticed = (called) => (contextOf(called.reply)?.additionalContext ?? '').split('\n').some((l) => l.startsWith('DeepBuild: a rule you wrote for ') && l.includes(`(${RULE_FILE})`) && l.endsWith(RULE));
export const anyRule = (called) => JSON.stringify(called.reply ?? null).includes(RULE);
export const said = (called) => JSON.stringify({ ack: called.ack, reply: called.reply, ...(called.timedOut ? { timedOut: true } : {}) });

function call(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let pending = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`${method} got no answer in 30 s`)); }, 30_000); // deadline: a read the hub never answers fails after 30 s
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.setEncoding('utf8').on('data', (chunk) => {
      pending += chunk;
      while (pending.includes('\n')) {
        const end = pending.indexOf('\n');
        const line = JSON.parse(pending.slice(0, end));
        pending = pending.slice(end + 1);
        if (step++ === 0) sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        else if (line.role === 'cli') sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        else if (line.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else resolve(line.result);
        }
      }
    });
  });
}

export async function startsOf(hub, sessions) {
  const until = Date.now() + 60_000;
  let starts = [];
  while (Date.now() < until) {
    starts = (await call(hub, 'events.read', { after: 0, limit: 1000, kinds: ['session.start'] })).events ?? [];
    if (sessions.every((id) => starts.some((e) => e.session === id))) break;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: polls the record every 250 ms, bounded by the 60 s loop above
  }
  return new Map(sessions.map((id) => [id, starts.find((e) => e.session === id)]));
}
