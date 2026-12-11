import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const TWIN = process.env.TWIN_2676C ? fileURLToPath(new URL(`./twins/${process.env.TWIN_2676C}.mjs`, import.meta.url)) : undefined;

const BASE_BEAT_MS = 1000;
const LOADED_MACHINE_ALLOWANCE_MS = 1500;
const BASE_SEEN_MS = {
  deepOff: BASE_BEAT_MS + LOADED_MACHINE_ALLOWANCE_MS,
  newAsk: LOADED_MACHINE_ALLOWANCE_MS,
  sessionGone: BASE_BEAT_MS + LOADED_MACHINE_ALLOWANCE_MS,
  defaultAfterDeadline: BASE_BEAT_MS + LOADED_MACHINE_ALLOWANCE_MS,
};
const HUB_READY_MS = 120_000;
const QUESTION = 'Which road for 2676 redraft c?';
const LONG = { timeout: 300_000 };

function envWithout(home) {
  const kept = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(DEEP_|NODE_OPTIONS$|CLAUDE|ANTHROPIC)/.test(name)));
  return { ...kept, HOME: home, DEEP_HUB_TEST_CONFIRM: join(home, 'os-confirms-you') };
}

function homeWhereTheOsConfirmsYou(t) {
  const home = realpathSync(mkdtempSync('/tmp/2676c-'));
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'config.json'), JSON.stringify({ asks: { deadline: { taste: '1m' }, default: { taste: 'recommended' } } }));
  writeFileSync(join(home, 'os-confirms-you'), 'confirmed\n');
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return home;
}

function within(promise, ms) {
  let timer;
  const missed = new Promise((resolve) => { timer = setTimeout(resolve, Math.max(0, ms), undefined); }); // deadline: what isn't seen by then failed its base time
  return Promise.race([promise, missed]).finally(() => clearTimeout(timer));
}

function exitOf(child) {
  return child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : once(child, 'exit');
}

async function startHub(t, home) {
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env: { ...envWithout(home), ...(TWIN ? { NODE_OPTIONS: `--import=${TWIN}` } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  hub.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  t.after(async () => {
    hub.kill('SIGTERM');
    await exitOf(hub);
  });
  const lines = createInterface({ input: hub.stdout });
  const ready = await within(new Promise((resolve) => {
    lines.on('line', (line) => { if (line.includes('"ready":true')) resolve(line); });
    hub.once('exit', () => resolve(undefined));
  }), HUB_READY_MS);
  assert.ok(ready, `BLOCKED: the hub on ${redact(home, home)} printed no ready line within ${HUB_READY_MS} ms: ${redact(stderr, home)}`);
  return hub;
}

function redact(text, home) {
  return String(text).split(home).join('~');
}

async function openStream(t, home) {
  const root = join(home, '.deepbuild');
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const sock = net.connect(join(root, 'hub.sock'));
  t.after(() => sock.destroy());
  const frames = [];
  const waiting = new Set();
  let subscribed;
  const answered = new Promise((resolve) => { subscribed = resolve; });
  let said = 0;
  createInterface({ input: sock }).on('line', (raw) => {
    const line = JSON.parse(raw);
    if (said++ === 0) return sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
    if (line.role !== undefined && !line.id) return sock.write(`${JSON.stringify({ v: 1, id: 'stream', method: 'stream.subscribe', params: { after: 0 } })}\n`);
    if (line.id === 'stream' && !line.event) return subscribed(line);
    if (!line.event) return;
    const frame = { event: line.event, at: Date.now() };
    frames.push(frame);
    for (const w of [...waiting]) if (w.match(frame.event)) { waiting.delete(w); w.resolve(frame); }
  });
  const reply = await within(answered, 30_000);
  assert.ok(reply && reply.result, `BLOCKED: the hub's stream.subscribe answered ${JSON.stringify(reply)}`);
  return {
    next(match) {
      const had = frames.find((f) => match(f.event));
      return had ? Promise.resolve(had) : new Promise((resolve) => waiting.add({ match, resolve }));
    },
  };
}

async function deep(home, args) {
  const child = spawn(process.execPath, [CLI, ...args], { cwd: home, env: envWithout(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
  const [code] = await once(child, 'exit');
  return { code, out: redact(out, home), at: Date.now() };
}

function claudeSession(home, id) {
  const work = join(home, 'work');
  const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(work, { recursive: true });
  mkdirSync(projects, { recursive: true });
  const transcript = join(projects, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return { id, work, transcript };
}

function hookAsDeepHookSends(home, session, agentPid, event, extra = {}) {
  const payload = { session_id: session.id, transcript_path: session.transcript, cwd: session.work, hook_event_name: event, ...extra };
  const line = `${JSON.stringify({ v: 1, agent: 'claude-code', event, seq: String(BigInt(Date.now()) * 1_000_000n), id: `hook-${event}-${Date.now()}`, pid: process.pid, ppid: agentPid, matched: [], payload })}\n`;
  const sock = net.connect(join(home, '.deepbuild', 'hub.sock'));
  const answered = new Promise((resolve) => {
    let n = 0;
    createInterface({ input: sock }).on('line', (raw) => {
      n++;
      if (n === 1) sock.write(line);
      if (n === 3) { sock.destroy(); resolve(JSON.parse(raw)); }
    });
    sock.on('error', () => resolve(undefined));
  });
  return within(answered, 60_000);
}

function deepMcp(t, home, cwd) {
  const child = spawn(process.execPath, [CLI, 'mcp'], { cwd, env: envWithout(home), stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(async () => {
    child.stdin.end();
    child.kill('SIGTERM');
    await exitOf(child);
  });
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (raw) => {
    const m = JSON.parse(raw);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  });
  let ids = 0;
  return (method, params) => new Promise((resolve) => {
    const id = ++ids;
    waiting.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

test('#2676.5662d38e deep off, once the OS confirms you, is seen on the hub\'s stream within the base\'s time', LONG, async (t) => {
  const home = homeWhereTheOsConfirmsYou(t);
  await startHub(t, home);
  const stream = await openStream(t, home);
  const off = await deep(home, ['off']);
  assert.equal(off.code, 0, `BLOCKED: deep off didn't get past the OS confirmation, so nothing can be timed: exited ${off.code}: ${off.out}`);
  const seen = await within(stream.next((e) => e.kind === 'holds.watch' && e.data?.cause === 'off' && e.data?.on === true), BASE_SEEN_MS.deepOff);
  t.diagnostic(`deep off seen ${seen ? `${seen.at - off.at} ms after it exited 0` : 'never'}`);
  assert.ok(seen, `deep off exited 0 but its watch-only hold (holds.watch, cause off) wasn't seen on the hub's stream within ${BASE_SEEN_MS.deepOff} ms, the base's ${BASE_BEAT_MS} ms gates beat plus ${LOADED_MACHINE_ALLOWANCE_MS} ms for a loaded machine`);
});

test('#2676.5662d38e a new ask, a session gone and the ask\'s default at its deadline are each seen on the hub\'s stream within the base\'s times', LONG, async (t) => {
  const home = homeWhereTheOsConfirmsYou(t);
  await startHub(t, home);
  const stream = await openStream(t, home);

  const asking = claudeSession(home, '2676c000-0000-4000-8000-000000000001');
  const started = await hookAsDeepHookSends(home, asking, process.pid, 'SessionStart', { source: 'startup' });
  assert.ok(started, 'BLOCKED: the hub never answered the asking session\'s SessionStart hook');
  const tools = deepMcp(t, home, asking.work);
  const init = await within(tools('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: '2676c', version: '1' } }), 60_000);
  assert.ok(init?.result, `BLOCKED: deep mcp didn't initialize: ${JSON.stringify(init)}`);
  const raised = Date.now();
  void tools('tools/call', { name: 'deep_ask', arguments: { kind: 'taste', question: QUESTION, options: [{ id: 'first', label: 'North' }, { id: 'second', label: 'South' }], recommended: 'second' } });
  const created = await within(stream.next((e) => e.kind === 'ask.created' && e.data?.question === QUESTION), BASE_SEEN_MS.newAsk);
  t.diagnostic(`new ask seen ${created ? `${created.at - raised} ms after deep_ask was called` : 'never'}`);
  assert.ok(created, `the new ask "${QUESTION}" wasn't seen on the hub's stream within ${BASE_SEEN_MS.newAsk} ms of deep_ask, the base's ${LOADED_MACHINE_ALLOWANCE_MS} ms for a loaded machine with no beat to wait for`);
  const handle = `ask:${created.event.id}`;
  const deadline = Number(created.event.data.deadline);
  assert.ok(Number.isFinite(deadline), `BLOCKED: ${handle} carries no deadline: ${JSON.stringify(created.event.data)}`);

  const agent = spawn('/bin/sleep', ['600'], { stdio: 'ignore' });
  t.after(async () => {
    agent.kill('SIGKILL');
    await exitOf(agent);
  });
  const going = claudeSession(home, '2676c000-0000-4000-8000-000000000002');
  assert.ok(await hookAsDeepHookSends(home, going, agent.pid, 'SessionStart', { source: 'startup' }), 'BLOCKED: the hub never answered the second session\'s SessionStart hook');
  assert.ok(await hookAsDeepHookSends(home, going, agent.pid, 'UserPromptSubmit', { prompt: 'go' }), 'BLOCKED: the hub never answered the second session\'s UserPromptSubmit hook');
  agent.kill('SIGKILL');
  await exitOf(agent);
  const ended = Date.now();
  const gone = await within(stream.next((e) => e.kind === 'session.gone' && JSON.stringify(e).includes(going.id)), BASE_SEEN_MS.sessionGone);
  t.diagnostic(`session gone seen ${gone ? `${gone.at - ended} ms after its agent's process ended` : 'never'}`);
  assert.ok(gone, `session ${going.id}, whose agent's process ended, wasn't seen gone (session.gone) on the hub's stream within ${BASE_SEEN_MS.sessionGone} ms, the base's ${BASE_BEAT_MS} ms gone beat plus ${LOADED_MACHINE_ALLOWANCE_MS} ms for a loaded machine`);

  const defaulted = await within(stream.next((e) => e.kind === 'ask.defaulted' && e.subject === handle), deadline - Date.now() + BASE_SEEN_MS.defaultAfterDeadline);
  t.diagnostic(`default seen ${defaulted ? `${defaulted.at - deadline} ms after its deadline` : 'never'}`);
  assert.ok(defaulted, `the ask ${handle} ("${QUESTION}") never took its default at its deadline: no ask.defaulted was seen on the hub's stream within ${BASE_SEEN_MS.defaultAfterDeadline} ms after its deadline, the base's ${BASE_BEAT_MS} ms asks beat plus ${LOADED_MACHINE_ALLOWANCE_MS} ms for a loaded machine`);
  assert.equal(defaulted.event.data?.answer, 'second', `the ask ${handle} took ${JSON.stringify(defaulted.event.data)} at its deadline, not its recommended default, second`);
});
