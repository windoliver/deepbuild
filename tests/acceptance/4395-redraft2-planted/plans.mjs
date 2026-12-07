import { join } from 'node:path';
import { control, copyLedger, follow, rawOf, seedMonth, sqlite, startHub, stopHub } from './hub.mjs';

const FIXTURE_ROWS = 100;
const NOT_ALIAS = new Set(['WHERE', 'ON', 'JOIN', 'LEFT', 'INNER', 'CROSS', 'ORDER', 'GROUP', 'LIMIT', 'UNION', 'INDEXED', 'NOT', 'USING', 'AND', 'OR', 'HAVING', 'WINDOW', 'EXCEPT', 'INTERSECT', 'FROM', 'SELECT', 'AS', 'NATURAL', 'OUTER']);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export const READS = [
  { name: 'inbox.read', params: () => ({}) },
  { name: 'sessions.read', params: () => ({}) },
  { name: 'status.read', params: () => ({}) },
  { name: 'ask.card', params: (seeded) => ({ ask: seeded.ask }) },
  { name: 'changes.read', params: (seeded) => ({ id: seeded.claim }), label: 'changes.read (the claim, its runs and its verdicts)' },
];
const asksByStatus = (entry) => entry.via === 'raw' && /\bFROM\s+asks\b/i.test(entry.query) && /\bstatus\b/i.test(rawOf(entry).sql.split(/\bWHERE\b/i).slice(1).join(' '));
const dueLookup = (entry) => asksByStatus(entry) && /\bdeadline\b/i.test(rawOf(entry).sql.split(/\bWHERE\b/i).slice(1).join(' '));

export async function monthOfReads(home) {
  const seeded = await seedMonth(home, Date.now());
  const log = join(home, 'reads.jsonl');
  const hub = await startHub(home, { DEEP_HUB_TEST_READS: log });
  const more = follow(log);
  const windows = [];
  try {
    await control(hub, (call) => call('inbox.read'));
    more();
    const idle = [];
    for (const start = Date.now(); (!idle.some(dueLookup) || Date.now() - start < 3000) && Date.now() - start < 60_000; await sleep(250)) idle.push(...more());
    const beat = new Set(idle.map((e) => normal(rawOf(e).sql)));
    windows.push({ name: "the hub's asks beat (its due-ask lookup by status and deadline, and its waiting-ask lookup)", reads: idle.some(dueLookup) ? idle.filter(asksByStatus) : [] });
    for (const read of READS) {
      await control(hub, (call) => call(read.name, read.params(seeded)));
      windows.push({ name: read.label ?? read.name, reads: more().filter((e) => !beat.has(normal(rawOf(e).sql))) });
    }
  } finally {
    await stopHub(hub);
  }
  return { seeded, ledger: seeded.ledger, windows };
}

function aliases(sql) {
  const map = new Map();
  for (const m of sql.matchAll(/(?:\bFROM|\bJOIN|,)\s+([A-Za-z_][\w]*)(?:\s+(?:AS\s+)?([A-Za-z_][\w]*))?/gi)) {
    const [, table, alias] = m;
    if (alias && !NOT_ALIAS.has(alias.toUpperCase())) map.set(alias, [...(map.get(alias) ?? []), table]);
    map.set(table, [...(map.get(table) ?? []), table]);
  }
  return map;
}
const namedQueries = (sql) => new Set([...sql.matchAll(/(?:\bWITH(?:\s+RECURSIVE)?|,)\s+([A-Za-z_]\w*)\s+AS\s+(?:NOT\s+)?(?:MATERIALIZED\s+)?\(/gi)].map((m) => m[1]));

const normal = (sql) => sql.replace(/'[0-9A-Za-z:._-]{16,}'/g, "'…'").replace(/\(\s*'…'(?:\s*,\s*'…')*\s*\)/g, "('…')");

export function fixtureTables(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name)
    .filter((name) => db.prepare(`SELECT count(*) AS n FROM (SELECT 1 FROM "${name.replace(/"/g, '""')}" LIMIT ${FIXTURE_ROWS})`).get().n >= FIXTURE_ROWS);
}

export function planCheck(db, windows) {
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  const FIXTURE_TABLES = fixtureTables(db);
  return windows.map(({ name, reads }) => {
    const raws = reads.filter((r) => r.via === 'raw');
    const scans = new Map(), searched = new Set(), errors = new Map();
    for (const entry of raws) {
      const { sql, params } = rawOf(entry);
      let plan;
      try {
        plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params).map((r) => r.detail);
      } catch (error) {
        errors.set(normal(sql), error.message);
        continue;
      }
      const map = aliases(sql), named = namedQueries(sql);
      const resolve = (target) => {
        if (named.has(target)) return [];
        const meant = tables.has(target) ? [target] : (map.get(target) ?? []);
        return meant.some((t) => named.has(t)) ? [] : meant.filter((t) => tables.has(t));
      };
      for (const detail of plan) {
        const m = /^(SCAN|SEARCH) (\S+)(.*)$/.exec(detail);
        if (!m || / VIRTUAL TABLE /.test(detail)) continue;
        const fixture = resolve(m[2]).filter((t) => FIXTURE_TABLES.includes(t));
        if (!fixture.length) continue;
        if (m[1] === 'SEARCH') searched.add(fixture[0]);
        else if (/\bWHERE\b/i.test(sql)) scans.set(`${normal(sql)}\n      plan: ${detail} (${fixture.join(' or ')})`, true);
      }
    }
    return { name, fixture: FIXTURE_TABLES, raws: raws.length, searched: [...searched], scans: [...scans.keys()], errors: [...errors].map(([sql, error]) => `${sql}\n      EXPLAIN failed: ${error}`) };
  });
}

export function verdictOf(results) {
  const problems = [];
  for (const r of results) {
    if (!r.raws) problems.push(`INCONCLUSIVE: ${r.name} logged no SQL read of the record`);
    else if (!r.searched.length) problems.push(`${r.name}: no plan row SEARCHes a 30-day fixture table (${r.fixture.join(', ')})`);
    for (const e of r.errors) problems.push(`INCONCLUSIVE: ${r.name}: ${e}`);
    for (const s of r.scans) problems.push(`${r.name} scans a 30-day fixture table:\n      ${s}`);
  }
  return problems;
}

export function checkLedger(file, windows) {
  const db = sqlite(file);
  try {
    return planCheck(db, windows);
  } finally {
    db.close();
  }
}

export function asksStatusDeadlineIndexes(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'asks'").all().map((r) => r.name)
    .filter((name) => {
      const columns = db.prepare(`SELECT name FROM pragma_index_info('${name.replace(/'/g, "''")}') ORDER BY seqno`).all().map((c) => c.name);
      return columns[0] === 'status' && columns.includes('deadline');
    });
}

export function plantedCopy(ledger, into) {
  const file = copyLedger(ledger, into);
  const db = sqlite(file, false);
  try {
    const dropped = asksStatusDeadlineIndexes(db);
    for (const name of dropped) db.exec(`DROP INDEX "${name.replace(/"/g, '""')}"`);
    return { file, dropped, left: asksStatusDeadlineIndexes(db) };
  } finally {
    db.close();
  }
}
