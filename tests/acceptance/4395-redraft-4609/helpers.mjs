import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
export const CRITERION = '#4395.951dacbc';
export const COUNTS = { events: 100_000, claims: 5_000, asks: 2_000 };
export const DAY = 86_400_000;
export const SPAN_DAYS = 30;
const SESSIONS = 200;

const BUILT = ['packages/cli/dist/main.js', 'packages/record/dist/index.js'];
export const unbuilt = () => {
  const missing = BUILT.filter((file) => !existsSync(join(REPO, file)));
  return missing.length ? `BLOCKED: ${REPO} is not built (${missing.join(', ')} missing); run npm ci and npm run build --workspaces --if-present there` : null;
};

export const tempHome = () => realpathSync(mkdtempSync('/tmp/dh4395r-'));
export const remove = (dir) => rmSync(dir, { recursive: true, force: true });

const ulidAt = (ms, n) => {
  const letters = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let value = (BigInt(ms) << 80n) | BigInt(n);
  let text = '';
  for (let i = 0; i < 26; i++) {
    text = letters[Number(value & 31n)] + text;
    value >>= 5n;
  }
  return text;
};

export async function seed(ledger, now) {
  const { openRecord } = await import(join(REPO, 'packages/record/dist/index.js'));
  let clock = now - SPAN_DAYS * DAY;
  const record = await openRecord({ path: ledger, now: () => clock });
  const core = (session) => ({ writer: 'core', actor: 'you', scope: 'you', session });
  const hook = (session) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  const sessions = Array.from({ length: SESSIONS }, (_, k) => ulidAt(now - SPAN_DAYS * DAY + k, 1 + k));
  const total = COUNTS.events;
  const step = (SPAN_DAYS * DAY - 60_000) / total;
  const room = total - SESSIONS - 4;
  const due = (n, count) => Math.floor(((n - SESSIONS + 1) * count) / room);
  let made = 0, claims = 0, asks = 0;
  const append = async (connection, input) => {
    made++;
    await record.append(connection, input);
  };
  for (let n = 0; made < total; n++) {
    const at = Math.floor(now - SPAN_DAYS * DAY + 1000 + n * step);
    clock = at;
    const session = sessions[n % SESSIONS];
    const id = ulidAt(at, 1_000_000 + n);
    if (n < SESSIONS) {
      await append(hook(session), { v: 1, id, kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: `/work/w${n}`, branch: `b${n}`, thread: `t${n}` } });
    } else if (claims < Math.min(COUNTS.claims, due(n, COUNTS.claims))) {
      claims++;
      await append(core(session), { v: 3, id, kind: 'claim.made', ts: at, data: { task_ref: `task:${ulidAt(at, 5_000_000 + n)}`, attempt: 1, commit: createHash('sha1').update(`c${n}`).digest('hex'), scope: 'session', predictions: [{ check: 'unit', expects: 'passed', at }], hash: createHash('sha256').update(`claim ${n}`).digest('hex') } });
    } else if (asks < Math.min(COUNTS.asks, due(n, COUNTS.asks))) {
      asks++;
      await append(core(session), {
        v: 6, id, kind: 'ask.created', ts: at,
        data: {
          kind: 'authority', may_answer: 'trusted_path', question: `Approve a budget of $4.00 for task:item${n}?`,
          options: [{ id: 'approve', label: 'Approve $4.00', decision: 'allow' }, { id: 'decline', label: 'Do not fund it', decision: 'deny' }],
          recommended: null, deadline: now + 120 * DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you',
          key: createHash('sha256').update(`ask ${n}`).digest('hex'),
          pinned_to: { kind: 'commit', ref: '1b9d9ab15d6372fa7f019e1632f27774fd80212a' },
          action: { kind: 'budget.issue', scope: { kind: 'issue', ref: `task:item${n}` }, runs: 1, cap_usd: 4, ends: now + 120 * DAY },
        },
      });
    } else {
      await append(hook(session), { v: 1, id, kind: 'session.activity', subject: `session:${session}`, ts: at, data: { activity: `step ${n}` } });
    }
  }
  await record.sync();
  await record.close();
}

export function recordCounts(ledger) {
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    const kind = (name) => db.prepare('SELECT COUNT(*) AS n FROM events WHERE kind = ?').get(name).n;
    const span = db.prepare('SELECT MIN(ts) AS first, MAX(ts) AS last FROM events').get();
    return { events: db.prepare('SELECT COUNT(*) AS n FROM events').get().n, claims: kind('claim.made'), asks: kind('ask.created'), days: (span.last - span.first) / DAY };
  } finally {
    db.close();
  }
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
const hubEnv = (home) => {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('TMUX') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C' };
};

export async function startHub(home) {
  mkdirSync(join(home, 'work'), { recursive: true });
  const child = spawn(process.execPath, [join(REPO, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: REPO, env: hubEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text) => (output = (output + text).slice(-20_000)));
  const ready = await new Promise((done) => {
    let first = '';
    const timer = setTimeout(() => done(null), 600_000);
    child.stdout.setEncoding('utf8').on('data', (text) => {
      first += text;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try {
        done(JSON.parse(first.split('\n')[0]));
      } catch {
        done(null);
      }
    });
    child.on('error', () => { clearTimeout(timer); done(null); });
    child.on('exit', () => { clearTimeout(timer); done(null); });
  });
  const hub = { child, pid: ready?.pid ?? child.pid, root: join(home, '.deepbuild'), socket: ready?.socket ?? join(home, '.deepbuild', 'hub.sock'), output: () => output };
  if (ready?.ready !== true) {
    await stopHub(hub);
    throw Error(`BLOCKED: the hub didn't start on ${home}: ${output.slice(-1500) || 'it printed no ready line'}`);
  }
  return hub;
}

export async function stopHub(hub) {
  const gone = hub.child.exitCode !== null || hub.child.signalCode !== null ? Promise.resolve() : new Promise((done) => hub.child.once('exit', done));
  for (const pid of new Set([hub.child.pid, hub.pid])) {
    try {
      if (pid) process.kill(pid, 'SIGTERM');
    } catch {
      continue;
    }
  }
  const late = new Promise((done) => setTimeout(done, 30_000).unref());
  await Promise.race([gone, late]);
  if (hub.child.exitCode === null && hub.child.signalCode === null) hub.child.kill('SIGKILL');
}

export async function control(hub, use) {
  const sock = net.connect(hub.socket);
  const lines = [];
  const wakers = new Set();
  let buffer = '';
  let ended = null;
  const wake = () => { for (const waker of [...wakers]) waker(); };
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      try {
        lines.push(JSON.parse(buffer.slice(0, at)));
      } catch {
        lines.push({});
      }
      buffer = buffer.slice(at + 1);
    }
    wake();
  });
  sock.on('error', (error) => { ended ??= error.message; wake(); });
  sock.on('close', () => { ended ??= 'the hub closed the connection'; wake(); });
  const next = (match, what) => new Promise((done, fail) => {
    const settle = (act, value) => { clearTimeout(timer); wakers.delete(check); act(value); };
    const check = () => {
      const at = lines.findIndex(match);
      if (at >= 0) return settle(done, lines.splice(at, 1)[0]);
      if (ended) settle(fail, Error(`BLOCKED: no ${what}: ${ended}`));
    };
    const timer = setTimeout(() => settle(fail, Error(`BLOCKED: no ${what} within 300 s`)), 300_000);
    wakers.add(check);
    check();
  });
  try {
    await next(() => true, 'hello from the hub');
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    const role = await next((line) => 'role' in line || 'error' in line, 'reply to the cli hello');
    if (role.role !== 'cli') throw Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(role)}; the hub said: ${hub.output().slice(-1500)}`);
    let calls = 0;
    return await use(async (method, params = {}) => {
      const id = `${method}#${++calls}`;
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      const reply = await next((line) => line.id === id && ('result' in line || 'error' in line), `reply to ${method}`);
      if ('error' in reply) throw Error(`BLOCKED: the hub refused ${method}: ${JSON.stringify(reply.error)}`);
      return reply.result;
    });
  } finally {
    sock.destroy();
  }
}
