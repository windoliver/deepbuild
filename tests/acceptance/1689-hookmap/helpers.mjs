import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_)/;

export const FAKES = {
  codexCopy: { name: 'tarnvessel', facts: 'codex.facts.json' },
  claudeCopy: { name: 'morquill', facts: 'claude-code.facts.json' },
  paseoCopy: { name: 'ulbrenna', facts: 'paseo.facts.json' },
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

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689m-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const work = join(home, 'work');
  mkdirSync(work);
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
  return { home, root, work, ulid };
}

export function hook(hub, agent, event, payload) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let got = '';
    let settled = false;
    let sent = false;
    let acked = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.destroy();
      const lines = got.split('\n').filter(Boolean);
      const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };
      resolve({ ack: lines[1] === undefined ? null : parse(lines[1]), raw: got });
    };
    const timer = setTimeout(finish, 20_000); // deadline: a hook the hub never acknowledges is read as no acknowledgement after 20 s
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      const count = got.split('\n').length - 1;
      if (count === 1 && !sent) { sent = true; sock.write(line); }
      if (count >= 3) finish();
      else if (count === 2 && !acked) acked = setTimeout(finish, 3_000); // deadline: a reply held past 3 s after its acknowledgement is not waited on; only the record is read
    });
    sock.on('close', finish);
    sock.on('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
  });
}

function call(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done) => {
    const got = [];
    let buffer = '';
    let finished = false;
    const sock = net.connect(join(hub.root, 'hub.sock'));
    const finish = (value) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); done(value); };
    const timer = setTimeout(() => finish('timeout'), 30_000); // deadline: a control call unanswered in 30 s is read as no answer
    sock.setEncoding('utf8');
    sock.on('error', () => finish('closed'));
    sock.on('close', () => finish('closed'));
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let parsed;
        try { parsed = JSON.parse(buffer.slice(0, i)); } catch { parsed = { unparsed: buffer.slice(0, i) }; }
        buffer = buffer.slice(i + 1);
        got.push(parsed);
        if (got.length === 1) sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        else if (got.length === 2) {
          if (parsed.error) return finish('closed');
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (parsed.id === 1) return finish(parsed);
      }
    });
  });
}

export async function events(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const reply = await call(hub, 'events.read', { after, limit: 1000 });
    if (typeof reply !== 'object' || !Array.isArray(reply.result?.events)) throw Error(`BLOCKED: the hub did not answer events.read: ${JSON.stringify(reply)}`);
    const page = reply.result.events;
    if (!page.length) return out;
    out.push(...page);
    after = page.at(-1).log_pos;
  }
}

export async function recordUntil(hub, holds, ms = 10_000) {
  const end = Date.now() + ms;
  for (;;) {
    const record = await events(hub);
    if (holds(record) || Date.now() > end) return record;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: one poll interval; the loop ends at its own deadline
  }
}

export const aboutSession = (record, session) => record.filter((e) => JSON.stringify(e).includes(session));
export const brief = (list) => JSON.stringify(list.map((e) => ({ kind: e.kind, subject: e.subject, data: e.data })));

const codexFields = (id) => ({ model: 'gpt-test', permission_mode: 'default', turn_id: `turn-${id.slice(0, 8)}` });

export function session(hub, agent, id, shape) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  const extra = shape === 'codex' ? codexFields(id) : {};
  const s = (event, more = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...extra, ...more });
  return {
    id,
    start: () => hook(hub, agent, 'SessionStart', s('SessionStart', { source: 'startup' })),
    prompt: (text) => hook(hub, agent, 'UserPromptSubmit', s('UserPromptSubmit', { prompt: text, prompt_id: `p-${hub.ulid(Date.now())}` })),
    tool: (tool, input) => hook(hub, agent, 'PreToolUse', s('PreToolUse', { tool_name: tool, tool_input: input, tool_use_id: `toolu_${hub.ulid(Date.now()).slice(-10)}` })),
  };
}

export function paseoTurn(hub, agent, id, provider) {
  return hook(hub, agent, 'agent.turn.before', { hook_event_name: 'agent.turn.before', session_id: id, cwd: hub.work, provider, paseo_agent: `pa-${id.slice(0, 8)}`, bind: 'hookmap-test', turn_id: `turn-${id.slice(0, 8)}` });
}
