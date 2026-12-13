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

export const FAKE = 'brintavel';

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const shipped = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', 'codex.facts.json'), 'utf8'));
  writeFileSync(join(folder, `${FAKE}.facts.json`), `${JSON.stringify({ ...shipped, agent: FAKE }, null, 2)}\n`);
  writeFileSync(join(folder, `${FAKE}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${FAKE}.parts.mjs`)).href)};\n`);
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'README.md'), 'shop\n');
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
  const agents = new Set();
  t.after(async () => {
    for (const agent of agents) if (agent.exitCode === null && agent.signalCode === null) process.kill(agent.pid, 'SIGKILL');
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
  return { home, root, work, ulid, agents };
}

export function agentProcess(hub) {
  const agent = spawn('sleep', ['600'], { stdio: 'ignore' });
  hub.agents.add(agent);
  const exited = new Promise((resolve) => agent.once('exit', resolve));
  return { pid: agent.pid, end: async () => { process.kill(agent.pid, 'SIGINT'); await exited; } };
}

function hook(hub, agent, event, ppid, payload) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, raw: got, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers is read as no acknowledgement after 60 s
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (got.split('\n').length === 2) sock.write(line);
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      let ack = null;
      try { ack = lines[1] === undefined ? null : JSON.parse(lines[1]); } catch { ack = lines[1]; }
      resolve({ ack, raw: got });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

export const rolloutIn = (hub, id) => join(hub.home, '.codex', 'sessions', '2026', '12', '03', `rollout-2026-12-03T10-00-00-${id}.jsonl`);
export const outsideHomes = (hub, id) => join(hub.home, 'elsewhere', `rollout-2026-12-03T10-00-00-${id}.jsonl`);
export const claudeTranscript = (hub, id) => join(hub.home, '.claude', 'projects', hub.work.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);

export async function codexTurn(hub, agent, id, transcript, ppid) {
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const s = (event, more = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, model: 'gpt-test', permission_mode: 'default', ...more });
  const start = await hook(hub, agent, 'SessionStart', ppid, s('SessionStart', { source: 'startup' }));
  const prompt = await hook(hub, agent, 'UserPromptSubmit', ppid, s('UserPromptSubmit', { prompt: 'read the readme', turn_id: `turn-${id.slice(0, 8)}` }));
  return [start, prompt];
}

export async function claudeTurn(hub, id, ppid) {
  const transcript = claudeTranscript(hub, id);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const s = (event, more = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...more });
  const start = await hook(hub, 'claude-code', 'SessionStart', ppid, s('SessionStart', { source: 'startup' }));
  const prompt = await hook(hub, 'claude-code', 'UserPromptSubmit', ppid, s('UserPromptSubmit', { prompt: 'read the readme' }));
  return [start, prompt];
}

function call(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`BLOCKED: no answer to ${method} within 30 s`)); }, 30_000); // deadline: a control call unanswered in 30 s is BLOCKED, not waited on
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); fail(error); });
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line;
        try { line = JSON.parse(buffer.slice(0, i)); } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1) {
          if (line.error) { clearTimeout(timer); sock.destroy(); return fail(Error(`BLOCKED: the hub refused the CLI's hello: ${JSON.stringify(line.error)}`)); }
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (line.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          return line.error ? fail(Error(`${method} refused: ${JSON.stringify(line.error)}`)) : done(line.result);
        }
      }
    });
  });
}

export async function eventsOf(hub, session) {
  const out = [];
  let after = 0;
  for (;;) {
    const result = await call(hub, 'events.read', { after, limit: 1000 });
    const page = result?.events ?? [];
    out.push(...page);
    if (page.length < 1000) break;
    after = page.at(-1).log_pos;
  }
  return out.filter((e) => e.session === session);
}

export async function until(read, met) {
  const deadline = Date.now() + 60_000; // deadline: the hub checks a watched process each second; 60 s without the event reads as never
  for (;;) {
    const got = await read();
    if (met(got) || Date.now() > deadline) return got;
    await new Promise((resolve) => setTimeout(resolve, 500)); // deadline: half a second between reads of the record
  }
}

export const hookEvents = (events) => events.filter((e) => e.kind === 'session.start' || e.kind === 'user.ask');
export const verifiedAll = (events) => hookEvents(events).length >= 2 && hookEvents(events).every((e) => e.unverified !== true);
export const unverifiedAll = (events) => hookEvents(events).length >= 2 && hookEvents(events).every((e) => e.unverified === true);
export const closedAtExit = (events) => events.some((e) => e.kind === 'session.end' && e.data?.reason === 'process_exited');
export const gone = (events) => events.some((e) => e.kind === 'session.gone');
export const brief = (events) => JSON.stringify(events.map((e) => ({ kind: e.kind, writer: e.writer, ...(e.unverified ? { unverified: true } : {}), ...(e.kind === 'session.end' ? { data: e.data } : {}) })));
