import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, SESSIONS, seedThirtyDays, unbuilt } from './fixture.mjs';

const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const CAPTURE = fileURLToPath(new URL('./capture.cjs', import.meta.url));
const Database = createRequire(join(REPO, 'packages', 'record', 'package.json'))('better-sqlite3');

export const READS = (seeded) => [
  ['inbox.read', {}],
  ['sessions.read', {}],
  ['status.read', {}],
  ['ask.card', { ask: seeded.ask }],
  ['changes.read', { id: seeded.claim }],
];

export function scratchHome(t) {
  const home = realpathSync(mkdtempSync('/tmp/q4395-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function hubEnv(home, log, confirm) {
  return {
    PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    CODEX_HOME: join(home, '.codex'),
    LC_ALL: 'C',
    TZ: 'UTC',
    NO_COLOR: '1',
    QUERY_PLANS_LOG_4395: log,
    DEEP_HUB_TEST_CONFIRM: confirm,
  };
}

function startHub(home, log) {
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(process.execPath, ['--require', CAPTURE, CLI, 'hub', 'run'], { cwd: home, env: hubEnv(home, log, confirm), stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
  const exited = new Promise((done) => child.on('close', () => done()));
  const ready = new Promise((done) => {
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      const at = out.indexOf('\n');
      if (at < 0) return;
      try {
        done(JSON.parse(out.slice(0, at)));
      } catch {
        done(undefined);
      }
    });
    exited.then(() => done(undefined));
  });
  const stop = async () => {
    const line = await ready;
    for (const pid of new Set([child.pid, line?.pid].filter(Boolean))) {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        continue;
      }
    }
    await exited;
  };
  return { ready, stop, stderr: () => stderr, root: join(home, '.deepbuild') };
}

function callHub(socket, token, method, params) {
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
          fail(Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(line.error)}`));
        } else if (step === 2 && line.id === 1) {
          sock.destroy();
          if (line.error) fail(Error(`BLOCKED: ${method} refused: ${JSON.stringify(line.error)}`));
          else done(line.result);
        }
      }
    });
  });
}

const sizeOf = (file) => (existsSync(file) ? statSync(file).size : 0);

function statementsBetween(log, from, to) {
  const text = readFileSync(log).subarray(from, to).toString('utf8');
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export async function runReadsOnSeededHub(home) {
  const why = unbuilt();
  if (why) throw Error(why);
  const ledger = join(home, '.deepbuild', 'ledger.db');
  const seeded = await seedThirtyDays(ledger, Date.now());
  const log = join(home, 'statements.jsonl');
  const hub = startHub(home, log);
  const ran = {};
  try {
    const ready = await hub.ready;
    if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start on the 30-day record:\n${hub.stderr().slice(-3000)}`);
    const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
    await callHub(ready.socket, token, 'status.read', {});
    for (const [method, params] of READS(seeded)) {
      const from = sizeOf(log);
      await callHub(ready.socket, token, method, params);
      ran[method] = statementsBetween(log, from, sizeOf(log));
    }
  } finally {
    await hub.stop();
  }
  return { ledger, seeded, ran };
}

const revived = (value) => (value && typeof value === 'object' && '$bigint' in value ? BigInt(value.$bigint) : value && typeof value === 'object' && '$buffer' in value ? Buffer.from(value.$buffer, 'base64') : value);
const bound = (params) => params.map((p) => (p && typeof p === 'object' && !('$bigint' in p) && !('$buffer' in p) ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, revived(v)])) : revived(p)));

const KEYWORDS = new Set(['where', 'on', 'join', 'left', 'inner', 'outer', 'cross', 'natural', 'order', 'group', 'limit', 'using', 'indexed', 'not', 'union', 'window', 'having', 'as', 'select', 'and', 'or']);

function namesIn(sql) {
  const aliases = new Map();
  for (const [, table, alias] of sql.matchAll(/(?:\bFROM|\bJOIN|,)\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?/gi)) {
    if (alias && !KEYWORDS.has(alias.toLowerCase())) aliases.set(alias, table);
    aliases.set(table, aliases.get(table) ?? table);
  }
  const ctes = new Set([...sql.matchAll(/(?:\bWITH(?:\s+RECURSIVE)?|,)\s+([A-Za-z_]\w*)(?:\s*\([^)]*\))?\s+AS\s+(?:NOT\s+)?(?:MATERIALIZED\s+)?\(/gi)].map(([, name]) => name));
  return { aliases, ctes };
}

export function fixtureTables(ledger) {
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
    const counted = tables.map((name) => {
      try {
        return [name, Number(db.prepare(`SELECT count(*) AS n FROM "${name}"`).get().n)];
      } catch {
        return [name, 0];
      }
    });
    return new Set(counted.filter(([, n]) => n >= SESSIONS).map(([name]) => name));
  } finally {
    db.close();
  }
}

export function queryPlanCheck(ledger, ran) {
  const tables = fixtureTables(ledger);
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  const findings = [];
  const searched = {};
  try {
    for (const [method, statements] of Object.entries(ran)) {
      searched[method] = 0;
      const seen = new Set();
      for (const { sql, params } of statements) {
        const key = JSON.stringify([sql, params]);
        if (seen.has(key)) continue;
        seen.add(key);
        let plan;
        try {
          plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...bound(params)).map((r) => r.detail);
        } catch (error) {
          findings.push({ method, table: null, line: `not planned: ${error.message}`, sql });
          continue;
        }
        const { aliases, ctes } = namesIn(sql);
        for (const line of plan) {
          const found = /^(SCAN|SEARCH) (\S+)/.exec(line);
          if (!found) continue;
          const [, op, name] = found;
          if (ctes.has(name) && !tables.has(name)) continue;
          const table = aliases.get(name) ?? name;
          if (!tables.has(table)) continue;
          if (op === 'SEARCH') searched[method] += 1;
          else findings.push({ method, table, line, sql });
        }
      }
    }
  } finally {
    db.close();
  }
  return { tables: [...tables].sort(), searched, findings };
}

export function describeFindings(findings) {
  return findings.map((f) => `  ${f.method}: ${f.line}${f.table && f.table !== f.line.split(' ')[1] ? ` (${f.table})` : ''}\n    ${f.sql.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
}

export function asksIndexesLedByStatusDeadline(ledger) {
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    return db.prepare("SELECT name FROM pragma_index_list('asks')").all().map((r) => r.name).filter((name) => {
      const columns = db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(name).map((r) => r.name);
      return columns[0] === 'status' && columns[1] === 'deadline';
    });
  } finally {
    db.close();
  }
}

export function dropIndexes(ledger, names) {
  const db = new Database(ledger, { fileMustExist: true });
  try {
    for (const name of names) db.exec(`DROP INDEX "${name}"`);
  } finally {
    db.close();
  }
}
