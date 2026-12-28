import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js', 'packages/asks/dist/index.js', 'target/debug/deep-hook'];
export function unbuilt() {
  const missing = BUILT.filter((file) => !existsSync(join(REPO, file)));
  return missing.length ? `BLOCKED: this checkout is not built (${missing.join(', ')} missing); run npm ci, npm run build --workspaces --if-present and cargo build -p deep-hook` : null;
}

export const tempHome = () => realpathSync(mkdtempSync('/tmp/dh4395a1-'));
export const remove = (dir) => rmSync(dir, { recursive: true, force: true });
export const ledgerOf = (home) => join(home, '.deepbuild', 'ledger.db');

const fromRepo = createRequire(join(REPO, 'package.json'));
const entry = (name) => import(pathToFileURL(fromRepo.resolve(name)).href);

export const DAY = 86_400_000;
export const SESSIONS = 600;
export const LIVE = 5;
export const EVENTS = 100_000;
export const CLAIMS = 5_000;
export const ASKS = 2_000;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let made = 0;
function ulid(ms) {
  let text = '', value = (BigInt(ms) << 80n) | BigInt(++made);
  for (let i = 0; i < 26; i++) { text = CROCKFORD[Number(value & 31n)] + text; value >>= 5n; }
  return text;
}
let sequenced = 0;
const seq = (ms) => (BigInt(ms) * 1_000_000n + BigInt(++sequenced % 1_000_000)).toString();
const hex40 = (n) => createHash('sha1').update(`commit ${n}`).digest('hex');

function sessionPlan(s) {
  const claims = s < CLAIMS % SESSIONS ? Math.floor(CLAIMS / SESSIONS) + 1 : Math.floor(CLAIMS / SESSIONS);
  const asks = s < ASKS % SESSIONS ? Math.floor(ASKS / SESSIONS) + 1 : Math.floor(ASKS / SESSIONS);
  const live = s >= SESSIONS - LIVE;
  return { claims, asks, live };
}
function toolCounts() {
  let fixed = 0;
  for (let s = 0; s < SESSIONS; s++) {
    const p = sessionPlan(s);
    fixed += 3 + p.claims + p.asks * (p.live ? 1 : 2) + (p.live ? 0 : 1);
  }
  const tools = EVENTS - fixed;
  return (s) => Math.floor(tools / SESSIONS) + (s < tools % SESSIONS ? 1 : 0);
}

export async function seedThirtyDays(ledger, end) {
  const { openRecord } = await entry('@deepbuild/record');
  const { askSources } = await entry('@deepbuild/asks');
  const taste = askSources().find((row) => row.kind === 'taste').fixture.ask;
  const clock = { now: end - 30 * DAY };
  const record = await openRecord({ path: ledger, now: () => clock.now });
  const hook = (session) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  const core = (session) => ({ writer: 'core', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  const toolsOf = toolCounts();
  let asked = 0, claimed = 0;
  for (let s = 0; s < SESSIONS; s++) {
    const plan = sessionPlan(s);
    const begin = end - 30 * DAY + Math.floor((s * 30 * DAY) / SESSIONS);
    const session = ulid(begin);
    const steps = [];
    let tools = toolsOf(s);
    const tool = () => { tools--; steps.push({ kind: 'tool' }); };
    steps.push({ kind: 'session.start' }, { kind: 'user.ask' });
    for (let a = 0; a < plan.asks; a++) {
      const n = ++asked;
      steps.push({ kind: 'ask.created', n });
      for (let k = 0; k < 10; k++) tool();
      if (!plan.live) steps.push({ kind: 'ask.defaulted', n });
    }
    for (let c = 0; c < plan.claims; c++) {
      steps.push({ kind: 'claim.made', n: ++claimed });
      for (let k = 0; k < 3; k++) tool();
    }
    while (tools > 0) tool();
    steps.push({ kind: 'agent.stop' });
    if (!plan.live) steps.push({ kind: 'session.end' });
    const askIds = new Map();
    const pending = [];
    clock.now = begin;
    steps.forEach((step, i) => {
      const at = begin + i * 1000;
      if (step.kind === 'session.start') pending.push(record.append(hook(session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: session } }));
      else if (step.kind === 'user.ask') pending.push(record.append(hook(session), { v: 1, id: ulid(at), kind: 'user.ask', ts: at, seq: seq(at), data: { msg: 0, text: 'run the tests and fix what fails', tasks: [], from: 'person' } }));
      else if (step.kind === 'tool') pending.push(record.append(hook(session), { v: 1, id: ulid(at), kind: i % 2 ? 'tool.before' : 'tool.after', ts: at, seq: seq(at), data: { kind: 'shell', paths: [], command: `npm test -- src/${i}.test.ts` } }));
      else if (step.kind === 'ask.created') {
        const id = ulid(at);
        askIds.set(step.n, id);
        const { deadline: _d, default: _f, ...data } = structuredClone(taste);
        const deadline = plan.live ? end + 400 * DAY : at + 5_000;
        pending.push(record.append(core(session), { v: 7, id, kind: 'ask.created', ts: at, data: { ...data, question: `Which header for screen ${step.n}?`, key: createHash('sha256').update(`taste:${step.n}`).digest('hex'), deadline, default: taste.recommended } }));
      } else if (step.kind === 'ask.defaulted') pending.push(record.append(core(session), { v: 1, id: ulid(at), kind: 'ask.defaulted', subject: `ask:${askIds.get(step.n)}`, ts: at, data: { answer: taste.recommended, plan_hash: null, decision: 'none' } }));
      else if (step.kind === 'claim.made') pending.push(record.append(core(session), { v: 1, id: ulid(at), kind: 'claim.made', ts: at, data: { task_ref: `session:${session}#m0`, attempt: step.n, commit: hex40(step.n), scope: 'session' } }));
      else if (step.kind === 'agent.stop') pending.push(record.append(hook(session), { v: 1, id: ulid(at), kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seq(at), data: { turn: 1, did_work: true } }));
      else pending.push(record.append(hook(session), { v: 1, id: ulid(at), kind: 'session.end', ts: at, data: { reason: 'exit' } }));
    });
    await Promise.all(pending);
  }
  const count = async (sql) => Number((await record.raw(sql))[0].n);
  const seeded = {
    events: await count('SELECT count(*) AS n FROM events'),
    claims: await count('SELECT count(*) AS n FROM claims'),
    asks: await count('SELECT count(*) AS n FROM asks'),
    sessions: await count('SELECT count(*) AS n FROM sessions'),
    span: Number((await record.raw('SELECT max(ts) - min(ts) AS n FROM events'))[0].n),
  };
  await record.close();
  return seeded;
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
function hubEnv(home) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('TMUX') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C' };
}
export async function startHub(home) {
  mkdirSync(join(home, 'work'), { recursive: true });
  const child = spawn(process.execPath, [join(REPO, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: REPO, env: hubEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text) => (output = (output + text).slice(-20_000)));
  const ready = await new Promise((done) => {
    let first = '';
    const timer = setTimeout(() => done(null), 300_000);
    child.stdout.setEncoding('utf8').on('data', (text) => {
      first += text;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try { done(JSON.parse(first.split('\n')[0])); } catch { done(null); }
    });
    child.on('error', () => { clearTimeout(timer); done(null); });
    child.on('exit', () => { clearTimeout(timer); done(null); });
  });
  const hub = { child, pid: ready?.pid ?? child.pid, root: join(home, '.deepbuild'), socket: ready?.socket ?? join(home, '.deepbuild', 'hub.sock'), output: () => output };
  if (ready?.ready !== true) {
    await stopHub(hub);
    throw Error(`BLOCKED: the hub didn't start: ${output.slice(-1500) || 'it printed no ready line'}`);
  }
  return hub;
}
export async function stopHub(hub) {
  const gone = hub.child.exitCode !== null || hub.child.signalCode !== null ? Promise.resolve() : new Promise((done) => hub.child.once('exit', done));
  for (const pid of new Set([hub.child.pid, hub.pid])) {
    try { if (pid) process.kill(pid, 'SIGTERM'); } catch { }
  }
  await Promise.race([gone, sleep(30_000)]);
  if (hub.child.exitCode === null && hub.child.signalCode === null) hub.child.kill('SIGKILL');
}

export async function controlConnection(hub) {
  const sock = net.connect(hub.socket);
  const got = [];
  let buffer = '', waiter = null, ended = null;
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const text = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      try { got.push(JSON.parse(text)); } catch { }
    }
    waiter?.();
  });
  sock.on('error', (error) => { ended ??= error.message; waiter?.(); });
  sock.on('close', () => { ended ??= 'the hub closed the connection'; waiter?.(); });
  const next = (match, what) => new Promise((done, fail) => {
    const timer = setTimeout(() => { waiter = null; fail(Error(`BLOCKED: no ${what} within 300 s`)); }, 300_000);
    const check = () => {
      const i = got.findIndex(match);
      if (i >= 0) { clearTimeout(timer); waiter = null; done(got.splice(i, 1)[0]); }
      else if (ended) { clearTimeout(timer); waiter = null; fail(Error(`BLOCKED: no ${what}: ${ended}`)); }
    };
    waiter = check;
    check();
  });
  await next(() => true, 'hello from the hub');
  sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
  const role = await next((line) => 'role' in line || 'error' in line, 'reply to the cli hello');
  if (role.role !== 'cli') throw Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(role)}`);
  let calls = 0;
  return {
    async call(method, params = {}) {
      const id = `${method}#${++calls}`;
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      const reply = await next((line) => line.id === id && ('result' in line || 'error' in line), `reply to ${method}`);
      if ('error' in reply) throw Error(`BLOCKED: the hub refused ${method}: ${JSON.stringify(reply.error)}`);
      return reply.result;
    },
    close: () => sock.destroy(),
  };
}

export function projectionIndexes(ledger) {
  const db = new DatabaseSync(ledger, { readOnly: true });
  try {
    return db.prepare("SELECT name, tbl_name AS tbl, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name <> 'events' ORDER BY name").all();
  } finally {
    db.close();
  }
}
export function dropIndexes(ledger, indexes) {
  const db = new DatabaseSync(ledger, { timeout: 30_000 });
  try { for (const index of indexes) db.exec(`DROP INDEX IF EXISTS "${index.name}"`); } finally { db.close(); }
}
export function createIndexes(ledger, indexes) {
  const db = new DatabaseSync(ledger, { timeout: 30_000 });
  try { for (const index of indexes) db.exec(index.sql); } finally { db.close(); }
}

export async function p95Ms(call, method, n) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    await call(method);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return times[Math.ceil(0.95 * n) - 1];
}

export function judgeRatio(min, ratios) {
  if (ratios.length !== 5 || ratios.some((r) => !Number.isFinite(r))) return { status: 'BLOCKED', min, ratios, reason: `five paired ratios are needed, got ${JSON.stringify(ratios)}` };
  if (ratios.every((r) => r >= min)) return { status: 'PASS', min, ratios };
  if (ratios.every((r) => r < min)) return { status: 'FAIL', min, ratios, reason: `every round's unindexed p95 is under ${min}x its indexed p95` };
  return { status: 'INCONCLUSIVE', min, ratios, reason: `the five rounds are neither all at ${min}x or more nor all under it` };
}
