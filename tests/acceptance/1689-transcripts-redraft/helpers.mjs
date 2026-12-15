import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const ADAPTERS_ENTRY = join(CHECKOUT, 'packages/adapters/dist/unchecked.js');
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PI_)/;

export const FAKES = { codex: 'quessarine', paseo: 'vandrelisk' };
const SHIPPED = { codex: 'codex', paseo: 'paseo' };

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const agent of ['claude-code', 'codex', 'pi', 'paseo']) copyFileSync(join(CHECKOUT, 'adapters', `${agent}.facts.json`), join(folder, `${agent}.facts.json`));
  for (const [model, fake] of Object.entries(FAKES)) {
    const facts = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', `${model}.facts.json`), 'utf8'));
    writeFileSync(join(folder, `${fake}.facts.json`), `${JSON.stringify({ ...facts, agent: fake }, null, 2)}\n`);
    writeFileSync(join(folder, `${fake}.parts.mjs`), [
      `import { shipped } from ${JSON.stringify(pathToFileURL(ADAPTERS_ENTRY).href)};`,
      `const { facts, mapHook, ...parts } = shipped().get(${JSON.stringify(SHIPPED[model])});`,
      'export default parts;',
      '',
    ].join('\n'));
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
  if (!existsSync(ADAPTERS_ENTRY)) throw Error(`BLOCKED: ${ADAPTERS_ENTRY.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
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
  const hub = { home, root, work, open: new Set(), agents: new Set() };
  t.after(async () => {
    for (const sock of hub.open) sock.destroy();
    for (const agent of hub.agents) if (agent.exitCode === null && agent.signalCode === null) agent.kill('SIGKILL');
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()), // deadline: a hub that never says it is up is BLOCKED, not waited on
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  return hub;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid() {
  let time = Date.now();
  let head = '';
  for (let i = 0; i < 10; i++) {
    head = CROCKFORD[time % 32] + head;
    time = Math.floor(time / 32);
  }
  return head + [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
}
let lastSeq = 0n;
function nextSeq() {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  return lastSeq.toString();
}
const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };

function hook(hub, agent, ppid, event, payload) {
  const request = `${JSON.stringify({ v: 1, agent, event, seq: nextSeq(), id: ulid(), pid: process.pid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    hub.open.add(sock);
    const lines = [];
    let buffer = '';
    let settled = false;
    const finish = (timedOut) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ agent, event, timedOut, ack: lines[1] === undefined ? null : parse(lines[1]) });
    };
    const timer = setTimeout(() => { finish(true); sock.destroy(); }, 60_000); // deadline: a hook the hub never acknowledges reads as unanswered instead of hanging the lane
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        lines.push(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (lines.length === 1) sock.write(request);
        if (lines.length === 2) finish(false);
      }
    });
    sock.on('close', () => { hub.open.delete(sock); finish(false); });
    sock.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

function agentProcess(hub) {
  const agent = spawn('sleep', ['600'], { stdio: 'ignore' });
  hub.agents.add(agent);
  return agent;
}

export async function endProcess(session) {
  const ended = new Promise((resolve) => session.process.once('exit', resolve));
  session.process.kill('SIGKILL');
  await ended;
}

function transcriptAt(path) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, '');
  return path;
}

export async function claudeSession(hub, id) {
  const alive = agentProcess(hub);
  const transcript = transcriptAt(join(hub.home, '.claude', 'projects', hub.work.replace(/[^0-9A-Za-z]/g, '-'), `${id}.jsonl`));
  const send = (event, extra) => hook(hub, 'claude-code', alive.pid, event, { session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...extra });
  const hooks = [await send('SessionStart', { source: 'startup' }), await send('UserPromptSubmit', { prompt: 'Say the package name', prompt_id: `p-${id.slice(0, 8)}` })];
  return handled(hub, { id, agent: 'claude-code', process: alive, hooks }, 'user.ask');
}

export async function codexSession(hub, agent, id) {
  const alive = agentProcess(hub);
  const transcript = transcriptAt(join(hub.home, '.codex', 'sessions', '2026', '12', '03', `rollout-2026-12-03T10-00-00-${id}.jsonl`));
  const send = (event, extra) => hook(hub, agent, alive.pid, event, { session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, model: 'gpt-test', permission_mode: 'default', ...extra });
  const hooks = [await send('SessionStart', { source: 'startup' }), await send('UserPromptSubmit', { prompt: 'Say the package name', turn_id: `turn-${id.slice(0, 8)}` })];
  return handled(hub, { id, agent, process: alive, hooks }, 'user.ask');
}

export async function paseoSession(hub, agent, id) {
  const alive = agentProcess(hub);
  const tag = id.slice(0, 8);
  const send = (event, extra) => hook(hub, agent, alive.pid, event, { hook_event_name: event, session_id: id, cwd: hub.work, provider: 'copilot', paseo_agent: `agent-${tag}`, bind: `bind-${tag}`, ...extra });
  const hooks = [await send('agent.turn.before', { turn_id: `turn-${tag}` }), await send('agent.turn.after', { turn_id: `turn-${tag}`, outcome: 'completed' })];
  return handled(hub, { id, agent, process: alive, hooks }, 'agent.stop');
}

function call(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`no answer to ${method} within 30 s`)); }, 30_000); // deadline: a control call the hub never answers fails the test instead of hanging the lane
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); fail(error); });
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1) {
          if (line?.error) { clearTimeout(timer); sock.destroy(); return fail(Error(`the hub refused the CLI's hello: ${JSON.stringify(line.error)}`)); }
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (line?.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          return line.error ? fail(Error(`${method} refused: ${JSON.stringify(line.error)}`)) : done(line.result);
        }
      }
    });
  });
}

async function eventsOf(hub, kinds) {
  const out = [];
  for (let after = 0; ;) {
    const page = (await call(hub, 'events.read', { after, limit: 1000, kinds })).events ?? [];
    if (!page.length) return out;
    out.push(...page);
    after = page.at(-1).log_pos;
  }
}

const ofSession = (event, session) => (event.session ?? event.session_id) === session.id || String(event.subject ?? '').endsWith(session.id.replace(/[^0-9A-Za-z]/g, ''));

export async function endingsOf(hub, session, until) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const found = (await eventsOf(hub, ['session.gone', 'session.end'])).filter((e) => ofSession(e, session));
    if (until(found) || Date.now() > deadline) return found;
    await new Promise((resolve) => setTimeout(resolve, 500)); // deadline: the hub checks agents' processes each second, so the record is polled twice a second for up to 30 s
  }
}

async function handled(hub, session, kind) {
  const deadline = Date.now() + 30_000;
  while (!(await eventsOf(hub, [kind])).some((e) => ofSession(e, session)) && Date.now() <= deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: the core checks a hook against its session after acknowledging it, so its process lives until the hook's event is recorded, polled for up to 30 s
  }
  return session;
}

export const gone =(found) => found.some((e) => e.kind === 'session.gone');
export const closedAtExit = (found) => found.some((e) => e.kind === 'session.end' && e.data?.reason === 'process_exited');
export const refused = (session) => session.hooks.filter((h) => h.timedOut || !h.ack || typeof h.ack !== 'object' || h.ack.error !== undefined);
export const said = (session, found) => JSON.stringify({ agent: session.agent, hooks: session.hooks.map((h) => ({ event: h.event, timedOut: h.timedOut, ack: h.ack })), endings: found.map((e) => ({ kind: e.kind, data: e.data })) });
