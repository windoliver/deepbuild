import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ASKS, CLAIMS, connectCli, EVENTS, makeHome, seedThirtyDays, startHub } from './record-30-days.mjs';

const HOT = new Set(['asks', 'sessions', 'claims', 'runs', 'verdicts', 'commits', 'turn_events', 'attempts', 'leases', 'wiki_claims', 'wiki_sources', 'session_files', 'returns']);
const NOT_ALIASES = new Set(['where', 'on', 'join', 'left', 'inner', 'cross', 'natural', 'group', 'order', 'limit', 'using', 'indexed', 'not', 'union', 'window', 'having', 'set', 'values', 'and', 'or', 'except', 'intersect', 'outer', 'full', 'right']);
const READS = 3;

const statementsBetween = (log, from, to) => readFileSync(log, 'utf8').slice(from, to).split('\n').filter(Boolean).map((line) => JSON.parse(line).sql);
const logSize = (log) => statSync(log, { throwIfNoEntry: false })?.size ?? 0;

function hotTablesNamedIn(sql) {
  const names = new Map();
  for (const [, table, alias] of sql.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?/gi)) {
    if (!HOT.has(table)) continue;
    names.set(table, table);
    if (alias && !NOT_ALIASES.has(alias.toLowerCase())) names.set(alias, table);
  }
  for (const [, table] of sql.matchAll(/\b(?:UPDATE|INTO)\s+([A-Za-z_]\w*)/gi)) if (HOT.has(table)) names.set(table, table);
  return names;
}

function planOf(db, sql) {
  const names = hotTablesNamedIn(sql);
  if (!names.size) return { hot: false };
  let rows;
  try {
    rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all();
  } catch (error) {
    return { hot: true, unread: `${error.message}: ${sql}` };
  }
  const lines = rows.map((row) => row.detail);
  const onHot = lines.map((detail) => ({ detail, match: /^(SCAN|SEARCH) (\S+)/.exec(detail) })).filter(({ match }) => match && names.has(match[2]));
  const unintended = onHot.filter(({ detail, match }) => match[1] === 'SCAN' || /AUTOMATIC/.test(detail)).map(({ detail }) => `${detail} in ${sql}`);
  return { hot: true, searches: onHot.some(({ match }) => match[1] === 'SEARCH'), unintended };
}

test('AC1 #4395.951dacbc: inbox.read, sessions.read, status.read, ask.card and the claim and verdict lookups on a 30-day record search the hot tables by index and scan none', { timeout: 1_800_000 }, async () => {
  const { home, root, remove } = makeHome();
  const log = join(home, 'statements.jsonl');
  let hub;
  let cli;
  try {
    const seeded = await seedThirtyDays(root);
    assert.equal(seeded.events, EVENTS);
    assert.ok(seeded.openAsks.length > 0);
    hub = await startHub(home, root, log);
    cli = await connectCli(root, hub.token);
    const served = logSize(log);
    const reads = [
      ['inbox.read', {}],
      ['sessions.read', {}],
      ['status.read', {}],
      ['ask.card', { ask: seeded.openAsks[0] }],
    ];
    const windows = new Map();
    for (const [method, params] of reads) {
      const from = logSize(log);
      for (let n = 0; n < READS; n++) await cli.call(method, params);
      windows.set(method, [from, logSize(log)]);
    }
    const ended = logSize(log);
    cli.close();
    cli = undefined;
    await hub.stop();
    hub = undefined;
    const db = new DatabaseSync(root.ledger, { readOnly: true });
    try {
      const counts = db.prepare('SELECT (SELECT COUNT(*) FROM events) AS events, (SELECT COUNT(*) FROM claims) AS claims, (SELECT COUNT(*) FROM asks) AS asks').get();
      assert.ok(counts.events >= EVENTS, `the record holds ${counts.events} events, not ${EVENTS}`);
      assert.equal(counts.claims, CLAIMS);
      assert.equal(counts.asks, ASKS);
      const plans = new Map();
      const planFor = (sql) => plans.get(sql) ?? plans.set(sql, planOf(db, sql)).get(sql);
      const searched = [...windows].filter(([, [from, to]]) => !statementsBetween(log, from, to).some((sql) => planFor(sql).searches)).map(([method]) => method);
      assert.deepEqual(searched, [], 'every read searches a hot table by index');
      const hotStatements = [...new Set(statementsBetween(log, served, ended))].map(planFor).filter((plan) => plan.hot);
      assert.ok(hotStatements.length > 0, 'the reads ran statements on the hot tables');
      assert.deepEqual(hotStatements.flatMap((plan) => (plan.unread ? [plan.unread] : [])), [], 'every statement on a hot table has a query plan');
      assert.deepEqual(hotStatements.flatMap((plan) => plan.unintended ?? []), [], 'no statement scans a hot table');
    } finally {
      db.close();
    }
  } finally {
    cli?.close();
    await hub?.stop();
    remove();
  }
});
