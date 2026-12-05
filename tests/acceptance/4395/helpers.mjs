import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
export const SQL_HOOK = fileURLToPath(new URL('./sql.cjs', import.meta.url));
export const OPENS_SOURCE = fileURLToPath(new URL('./opens.c', import.meta.url));
export const HOT = new Set(['events', 'asks', 'sessions', 'claims', 'runs', 'verdicts', 'commits', 'turn_events', 'attempts', 'leases', 'wiki_claims', 'wiki_sources', 'session_files', 'returns']);
export const SURFACES = ['inbox.read', 'sessions.read', 'status.read', 'ask.card', 'changes.read'];
export const FIXTURE = { sessions: 200, live: 20, claims: 5000, asks: 2000, answered: 1000, events: 100_000 };

const Database = createRequire(join(REPO, 'packages', 'record', 'package.json'))('better-sqlite3');

export function scratch(t, prefix = '/tmp/r4395-') {
  const base = realpathSync(mkdtempSync(prefix));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}

export function envFor(home, extra = {}) {
  const env = {
    PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    CODEX_HOME: join(home, '.codex'),
    LC_ALL: 'C',
    TZ: 'UTC',
    NO_COLOR: '1',
  };
  for (const [key, value] of Object.entries(extra)) if (value !== undefined) env[key] = value;
  return env;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function ulidOf(ms, n) {
  let s = '';
  let value = (BigInt(ms) << 80n) | BigInt(n);
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
}

function requireBuilt() {
  for (const entry of [join(REPO, 'packages', 'record', 'dist', 'index.js'), CLI]) {
    if (!existsSync(entry)) throw Error(`BLOCKED: no build at ${entry}; run npm ci && npm run build --workspaces first`);
  }
}

function monthPlan(end) {
  const DAY = 86_400_000;
  const start = end - 30 * DAY;
  const step = Math.floor((30 * DAY - DAY) / FIXTURE.sessions);
  const claimsEach = FIXTURE.claims / FIXTURE.sessions;
  const asksEach = FIXTURE.asks / FIXTURE.sessions;
  const answeredEach = FIXTURE.answered / FIXTURE.sessions;
  const fixed = FIXTURE.sessions * 2 - FIXTURE.live + FIXTURE.claims * 2 + FIXTURE.asks + FIXTURE.answered;
  const pairs = Math.ceil((FIXTURE.events - fixed) / FIXTURE.sessions / 2);
  const plan = [];
  const ids = { sessions: [], claims: [], openAsks: [] };
  let n = 0;
  for (let s = 0; s < FIXTURE.sessions; s++) {
    const t0 = start + s * step;
    const S = ulidOf(t0, 9_000_000 + s);
    ids.sessions.push(S);
    const hook = { writer: 'hook', actor: 'you', scope: 'you', session: S };
    const core = { writer: 'core', actor: 'you', scope: 'you', session: S };
    let at = t0;
    const add = (conn, kind, v, data, extra = {}) => {
      at += 200;
      plan.push({ conn, input: { v, id: ulidOf(at, n++), kind, ts: at, ...extra, data } });
      return plan[plan.length - 1].input.id;
    };
    const seq = () => ({ seq: `${BigInt(at + 200) * 1_000_000n + BigInt(n % 1_000_000)}` });
    add(hook, 'session.start', 4, { agent: 'claude-code', worktree: `/work/shop-${s % 8}`, branch: 'main', thread: S, billing: {}, loads: [] }, seq());
    const between = Math.floor(pairs / (claimsEach + 1));
    let p = 0;
    for (let c = 0; c < claimsEach; c++) {
      for (let k = 0; k < between && p < pairs; k++, p++) {
        add(hook, 'tool.before', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, seq());
        add(hook, 'tool.after', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, seq());
      }
      const claim = add(core, 'claim.made', 3, { task_ref: `task:${ulidOf(t0, 8_000_000 + s * 100 + c)}`, attempt: 1, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', scope: 'session', predictions: [], hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' });
      ids.claims.push(claim);
      add(core, 'verdict.made', 1, { outcome: c % 3 === 0 ? 'FAIL' : 'PASS', verdict: `verdict:${ulidOf(at + 100, 7_000_000 + n)}`, claim: `claim:${claim}`, reasons: c % 3 === 0 ? ['R1 failed'] : [], requirements: [], smallest: c % 3 === 0 ? 'R1 failed' : null, points_to: null, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', key: { commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', doc_revisions: [], check_digests: [], state_digests: [], environment: 'node/darwin-arm64', tools: [] } });
    }
    for (; p < pairs; p++) {
      add(hook, 'tool.before', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, seq());
      add(hook, 'tool.after', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, seq());
    }
    for (let a = 0; a < asksEach; a++) {
      const ask = add(core, 'ask.created', 6, { kind: 'authority', may_answer: 'trusted_path', question: `Merge change ${a} of session ${s}?`, options: [{ id: 'merge', label: 'Merge it', decision: 'allow' }, { id: 'hold', label: 'Hold it', decision: 'deny' }], recommended: null, deadline: end + 7 * DAY + a, fallback: 'you', default: 'hold', provisional: false, owner: 'you', key: `${String(s).padStart(4, '0')}${String(a).padStart(4, '0')}`.padEnd(64, 'a'), pinned_to: { kind: 'commit', ref: '1b9d9ab15d6372fa7f019e1632f27774fd80212a' } });
      if (a < answeredEach) add(core, 'ask.answered', 1, { answer: 'merge', plan_hash: null, decision: 'allow' }, { subject: `ask:${ask}` });
      else ids.openAsks.push(ask);
    }
    if (s < FIXTURE.sessions - FIXTURE.live) add(hook, 'session.end', 1, { reason: 'other' }, seq());
  }
  return { plan: plan.sort((x, y) => x.input.ts - y.input.ts), ids };
}

export async function buildRecord(home) {
  requireBuilt();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const end = Date.now() - 3_600_000;
  const { plan, ids } = monthPlan(end);
  const { openRecord } = await import(pathToFileURL(join(REPO, 'packages', 'record', 'dist', 'index.js')).href);
  let clock = plan[0].input.ts;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => clock });
  try {
    for (let i = 0; i < plan.length; i += 500) {
      const batch = plan.slice(i, i + 500);
      clock = batch[batch.length - 1].input.ts;
      await Promise.all(batch.map(({ conn, input }) => record.append(conn, input).catch((error) => {
        throw Error(`BLOCKED: the record refused the fixture's ${input.kind}@${input.v}: ${error.message}`);
      })));
    }
  } finally {
    await record.close();
  }
  return { root, ledger: join(root, 'ledger.db'), events: plan.length, ids };
}

export function startHub(home, log, extra = {}) {
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = envFor(home, { SQL_LOG_4395: log, DEEP_HUB_TEST_CONFIRM: confirm, ...extra });
  const args = log ? ['--require', SQL_HOOK, CLI, 'hub', 'run'] : [CLI, 'hub', 'run'];
  const child = spawn(NODE, args, { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
  const exited = new Promise((done) => child.on('close', (code) => done(code)));
  const ready = new Promise((done) => {
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      const at = out.indexOf('\n');
      if (at >= 0) {
        try {
          done(JSON.parse(out.slice(0, at)));
        } catch {
          done(undefined);
        }
      }
    });
    exited.then(() => done(undefined));
  });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
  };
  return { ready, stop, stderr: () => stderr, root: join(home, '.deepbuild') };
}

export function call(socket, token, method, params) {
  return new Promise((done, fail) => {
    const sock = net.connect(socket);
    let buffer = '';
    let step = 0;
    sock.setEncoding('utf8');
    sock.on('error', fail);
    sock.on('data', (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line.role !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 1 && line.error) {
          sock.destroy();
          fail(Error(`the hub refused the hello: ${JSON.stringify(line.error)}`));
        } else if (step === 2 && line.id === 1) {
          sock.destroy();
          if (line.error) fail(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else done(line.result);
        }
      }
    });
  });
}

const sizeOf = (file) => (existsSync(file) ? readFileSync(file).length : 0);

function statementsIn(log, from, to, ledger) {
  const text = readFileSync(log).subarray(from, to).toString('utf8');
  const seen = new Map();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const entry = JSON.parse(line);
    if (!entry.db || !existsSync(entry.db) || realpathSync(entry.db) !== ledger) continue;
    seen.set(`${entry.sql}\0${entry.params}`, { sql: entry.sql, params: decoded(entry.params) });
  }
  return [...seen.values()];
}

function decoded(params) {
  return JSON.parse(params, (_, v) => (v && typeof v === 'object' && '$bigint' in v ? BigInt(v.$bigint) : v && typeof v === 'object' && '$hex' in v ? Buffer.from(v.$hex, 'hex') : v));
}

export async function observeSurfaces(t) {
  const base = scratch(t);
  const home = join(base, 'h');
  const built = await buildRecord(home);
  const log = join(base, 'sql.log');
  const hub = startHub(home, log);
  const bySurface = {};
  try {
    const ready = await hub.ready;
    if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start on the 30-day record:\n${hub.stderr().slice(-3000)}`);
    const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
    const params = {
      'inbox.read': {},
      'sessions.read': {},
      'status.read': {},
      'ask.card': { ask: `ask:${built.ids.openAsks[built.ids.openAsks.length >> 1]}` },
      'changes.read': { id: `claim:${built.ids.claims[built.ids.claims.length >> 1]}` },
    };
    for (const surface of SURFACES) await call(ready.socket, token, surface, params[surface]);
    for (const surface of SURFACES) {
      const from = sizeOf(log);
      await call(ready.socket, token, surface, params[surface]);
      bySurface[surface] = statementsIn(log, from, sizeOf(log), realpathSync(built.ledger));
    }
  } finally {
    await hub.stop();
  }
  return { base, ...built, bySurface };
}

function aliasesOf(sql) {
  const map = new Map();
  const words = /^(WHERE|JOIN|ON|LEFT|INNER|CROSS|OUTER|ORDER|GROUP|LIMIT|USING|NATURAL|UNION|SELECT|INDEXED|NOT|AND|OR|HAVING|WINDOW|EXCEPT|INTERSECT)$/i;
  for (const m of sql.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?/gi)) {
    map.set(m[1], m[1]);
    if (m[2] && !words.test(m[2])) map.set(m[2], m[1]);
  }
  return map;
}

export function planOf(db, { sql, params }) {
  return db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(Array.isArray(params) ? params : [])).map((row) => row.detail);
}

export function hotAccesses(db, statement) {
  const aliases = aliasesOf(statement.sql);
  return planOf(db, statement)
    .map((detail) => {
      const m = /^(SCAN|SEARCH) (\w+)/.exec(detail);
      if (!m) return undefined;
      const table = aliases.get(m[2]) ?? m[2];
      return HOT.has(table) ? { op: m[1], table, detail } : undefined;
    })
    .filter(Boolean);
}

export function scansOf(ledger, statements) {
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    const scans = [];
    let searches = 0;
    for (const statement of statements) {
      for (const access of hotAccesses(db, statement)) {
        if (access.op === 'SCAN') scans.push(`${access.table}: ${access.detail}  <-  ${statement.sql.slice(0, 240)}`);
        else searches++;
      }
    }
    return { scans, searches };
  } finally {
    db.close();
  }
}

export function copyLedger(ledger, to) {
  mkdirSync(dirname(to), { recursive: true });
  const db = new Database(ledger, { fileMustExist: true });
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    db.close();
  }
  copyFileSync(ledger, to);
  return to;
}

export function indexesOn(file, table) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(`SELECT name FROM pragma_index_list(?) WHERE origin = 'c'`).all(table).map(({ name }) => ({ name, columns: db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(name).map((c) => c.name) }));
  } finally {
    db.close();
  }
}

export function dropIndexes(file, names) {
  const db = new Database(file, { fileMustExist: true });
  try {
    for (const name of names) db.exec(`DROP INDEX "${name.replaceAll('"', '""')}"`);
  } finally {
    db.close();
  }
}

export function timedRuns(file, statements, runs) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const prepared = statements.map(({ sql, params }) => ({ stmt: db.prepare(sql), params: Array.isArray(params) ? params : [] }));
    const once = () => {
      const t0 = process.hrtime.bigint();
      for (const { stmt, params } of prepared) stmt.all(...params);
      return Number(process.hrtime.bigint() - t0) / 1e6;
    };
    for (let i = 0; i < 3; i++) once();
    return Array.from({ length: runs }, once);
  } finally {
    db.close();
  }
}

export function p95(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
}

export function cargo(args) {
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, maxBuffer: 1 << 26 });
  return { code: r.status, stderr: `${r.stderr ?? ''}${r.error ? r.error.message : ''}` };
}

const built = new Map();
export function buildDeepHook({ feature, release = false } = {}) {
  const key = `${feature ?? 'plain'}${release ? ':release' : ''}`;
  if (built.has(key)) return built.get(key);
  const args = ['build', '--locked', '-q', '-p', 'deep-hook', '--bin', 'deep-hook'];
  if (release) args.push('--release');
  const profile = release ? 'release' : 'debug';
  let binary = join(REPO, 'target', profile, 'deep-hook');
  if (feature) {
    const dir = join(REPO, 'target', feature);
    args.push('--features', feature, '--target-dir', dir);
    binary = join(dir, profile, 'deep-hook');
  }
  const r = cargo(args);
  if (r.code !== 0 || !existsSync(binary)) throw Error(`BLOCKED: deep-hook${feature ? ` with the feature ${feature}` : ''} did not build: cargo ${args.join(' ')} exited ${r.code}: ${r.stderr.slice(-1500)}`);
  built.set(key, binary);
  return binary;
}

export function buildOpens(dir) {
  const lib = join(dir, 'opens.dylib');
  execFileSync('cc', ['-dynamiclib', '-O2', '-o', lib, OPENS_SOURCE], { stdio: ['ignore', 'ignore', 'pipe'] });
  return lib;
}

export function preToolUse(cwd, command) {
  return { session_id: '6f1c2a4e-8b0d-4c3e-9a5f-1d2e3f405162', transcript_path: join(cwd, 'transcript.jsonl'), cwd, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: 'Bash', tool_input: { command }, tool_use_id: `toolu_${Math.random().toString(16).slice(2)}` };
}

export function hookRun(binary, home, cwd, command, extra = {}) {
  const r = spawnSync(binary, ['claude-code', 'PreToolUse'], { cwd, env: envFor(home, extra), input: JSON.stringify(preToolUse(cwd, command)), encoding: 'utf8', timeout: 2000 });
  return { pid: r.pid, code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', timedOut: r.error?.code === 'ETIMEDOUT' };
}

export function denied(r) {
  let said;
  try {
    const out = JSON.parse(r.stdout.trim());
    said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  } catch {
    said = undefined;
  }
  return !r.timedOut && (r.code === 2 || said === 'deny' || said === 'block');
}

export const shownRun = (r) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', past the 2 s bound' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 500))}, stderr ${JSON.stringify(r.stderr.slice(0, 500))}`;

export function opensOf(log, pid) {
  const lines = (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []).map((line) => line.split(' ')).filter(([, , of]) => Number(of) === pid);
  const open = new Map();
  const reads = [];
  const exit = lines.find(([what]) => what === 'exit');
  for (const [what, ns, , fd, ...rest] of lines) {
    if (what === 'open' && Number(fd) >= 0) open.set(fd, { path: rest.join(' '), at: BigInt(ns) });
    if ((what === 'mmap' || what === 'close') && open.has(fd)) {
      const o = open.get(fd);
      open.delete(fd);
      reads.push({ path: o.path, us: Number(BigInt(ns) - o.at) / 1000 });
    }
  }
  for (const o of open.values()) reads.push({ path: o.path, us: exit ? Number(BigInt(exit[1]) - o.at) / 1000 : Infinity });
  const named = (file) => reads.filter((r) => r.path === file || r.path.endsWith(`/.deepbuild/${file}`));
  return { rulesBin: named('rules.bin'), rulesJson: named('rules.json'), config: named('config.json'), lines: lines.length };
}

export const guardedCommand = (i) => `echo guard-${i}-call now`;
export const guardEntry = (i) => ({ match: `run:echo guard-${i}-call`, scope: 'all_repos', mode: 'block', reason: `Test guard ${i} holds this call.`, next_step: `Leave test guard ${i} alone.`, fail_closed: true });

export function guardEntries(count) {
  const entries = {};
  const proofs = {};
  for (let i = 0; i < count; i++) {
    const name = `test-guard-${i}`;
    entries[name] = guardEntry(i);
    proofs[name] = { planted: { tool_name: 'Bash', tool_input: { command: guardedCommand(i) } }, twin: { tool_name: 'Bash', tool_input: { command: `echo free-${i}-call` } } };
  }
  return { v: 1, entries, proofs };
}

export function runCli(args, home, extra = {}) {
  return new Promise((done) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: home, env: envFor(home, extra), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
    child.on('error', (error) => done({ code: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}
