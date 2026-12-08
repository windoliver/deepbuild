import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PI_)/;

export const FAKES = {
  codex: { name: 'thessarine', facts: 'codex.facts.json' },
  claude: { name: 'morvalique', facts: 'claude-code.facts.json' },
};

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const { name, facts } of Object.values(FAKES)) {
    const shipped = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', facts), 'utf8'));
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...shipped, agent: name }, null, 2)}\n`);
    writeFileSync(join(folder, `${name}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${name}.parts.mjs`)).href)};\n`);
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
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689t-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const work = join(home, 'work');
  gitRepo(work, home);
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

export function agentProcess(t) {
  const agent = spawn('sleep', ['600'], { stdio: 'ignore' });
  const gone = new Promise((resolve) => agent.once('exit', resolve));
  t.after(() => { if (agent.exitCode === null && agent.signalCode === null) agent.kill('SIGKILL'); });
  return { pid: agent.pid, end: () => { agent.kill('SIGKILL'); return gone; } };
}

export function codexRollout(hub, id) {
  const file = join(hub.home, '.codex', 'sessions', '2026', '12', '03', `rollout-2026-12-03T09-00-00-${id}.jsonl`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}

export function claudeTranscript(hub, id) {
  const file = join(hub.home, '.claude', 'projects', hub.work.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}

export function hook(hub, agent, event, payload, ppid) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid, matched: [], payload })}\n`;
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

export function payloadOf(shape, id, cwd, transcript) {
  const codex = shape === 'codex';
  const base = (event) => ({ session_id: id, ...(transcript === undefined && !codex ? {} : { transcript_path: transcript ?? null }), cwd, hook_event_name: event, ...(codex ? { model: 'gpt-test', permission_mode: 'default' } : {}) });
  return {
    SessionStart: { ...base('SessionStart'), source: 'startup' },
    UserPromptSubmit: { ...base('UserPromptSubmit'), prompt: 'read the package', prompt_id: `p-${id}`, ...(codex ? { turn_id: `turn-${id.slice(0, 8)}` } : {}) },
  };
}

export async function started(hub, agent, shape, id, transcript, ppid, { prompt = false } = {}) {
  const payloads = payloadOf(shape, id, hub.work, transcript);
  const start = await hook(hub, agent, 'SessionStart', payloads.SessionStart, ppid);
  if (!prompt) return [start];
  return [start, await hook(hub, agent, 'UserPromptSubmit', payloads.UserPromptSubmit, ppid)];
}

function control(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub did not answer ${method} within 60 s`)); }, 60_000); // deadline: a control call the hub never answers fails after 60 s
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line;
        try { line = JSON.parse(buffer.slice(0, i)); } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1) {
          if (line.error) { clearTimeout(timer); sock.destroy(); return reject(Error(`BLOCKED: the hub refused the CLI's hello: ${JSON.stringify(line.error)}`)); }
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (line.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          return line.error ? reject(Error(`BLOCKED: ${method} refused: ${JSON.stringify(line.error)}`)) : resolve(line.result);
        }
      }
    });
  });
}

export async function recorded(hub, kinds) {
  const out = [];
  for (let after = 0; ;) {
    const page = await control(hub, 'events.read', { after, limit: 1000, kinds });
    const events = page.events ?? [];
    out.push(...events);
    if (!page.more || !events.length) return out;
    after = events.at(-1).log_pos;
  }
}

export async function until(probe, ms) {
  const bound = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value || Date.now() > bound) return value;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: spaces the reads of the hub's record while a wait bounded by `ms` runs
  }
}

export const of = (events, kind, session) => events.filter((e) => e.kind === kind && e.session === session);
export const shown = (events, session) => JSON.stringify(events.filter((e) => e.session === session).map(({ kind, verified, data, agent }) => ({ kind, agent, verified, data })));
