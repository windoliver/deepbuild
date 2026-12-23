// check.kind@1's kit for the numbers kind (#87), run by the conformance package's one runner. A case is a SQLite file
// the judge builds in a temporary checkout, a numbers spec over it, and the run outcome it must come to. The fixed
// part holds numbers that hold, a planted wrong number, a planted term that changes nothing, a crashed query and a
// query past its deadline; the seeded part draws the totals. Each rule has one planted runner that breaks it alone.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { holding, plantedRuns, rulesOf } from '@deepbuild/conformance/findings';
import type { CheckContext, Fixture, Random, RunOutcome, SlotCase, SlotKitImpl } from '@deepbuild/conformance';
import type { AddedTerm, NumbersFill, NumbersSpec, StatedNumber } from './types.js';

const SLOT = 'check.kind@1';
const LONG = 60_000;
/** The deadline case: a query that takes far longer than DEADLINE ms. */
const DEADLINE = 300;

const RULES = {
  work: { id: 'outcome-from-numbers', rule: 'A stated number that its query or recount doesn\'t return, or an added term that changes nothing on its sample, fails at the check\'s assertion showing both values; numbers that hold pass.', message: 'reported a run other than what the numbers show', code: 'numbers_outcome' },
  deadline: { id: 'deadline-holds', rule: 'A run still going at its deadline is overran; a result that arrives after the deadline is never passed or failed.', message: 'reported a result after the deadline instead of overran', code: 'reported_after_deadline' },
  crash: { id: 'crash-output-kept', rule: 'A query that errors is a crash: failed, its error kept as a failure that isn\'t the check\'s assertion.', message: 'dropped a crashed run\'s output', code: 'crash_output_dropped' },
} as const;

interface Work { sql: string; numbers: StatedNumber[]; added: AddedTerm[]; deadline: number }
interface Expected { outcome: RunOutcome; assertion?: string; crash?: string }

const DB = 'shop.db';
const ORDERS = "CREATE TABLE orders (id INTEGER PRIMARY KEY, status TEXT NOT NULL, amount INTEGER NOT NULL); INSERT INTO orders VALUES (1, 'paid', 1000), (2, 'paid', 250), (3, 'refunded', 250);";
const REVENUE = 'SELECT SUM(amount) FROM orders';
const stated = (value: string, sql = REVENUE): StatedNumber => ({ where: 'dashboard: revenue', stated: value, query: { database: DB, sql } });
const filter = (term: string): AddedTerm => ({ kind: 'filter', term, with: `${REVENUE} WHERE ${term}`, without: REVENUE, sample: DB });
const work = (id: string, w: Partial<Work>, expected: Expected): Fixture =>
  ({ id, input: { sql: ORDERS, numbers: [], added: [], deadline: LONG, ...w } as unknown as Fixture['input'], expected: expected as unknown as Fixture['expected'] });

const FIXED: Fixture[] = [
  work('numbers-hold', { numbers: [stated('1,500')], added: [filter("status <> 'refunded'")] }, { outcome: 'passed' }),
  work('planted-three-times-too-high', { numbers: [stated('4,500')] }, { outcome: 'failed', assertion: 'states 4,500, and its query returns 1,500' }),
  work('planted-idle-filter', { added: [filter("status <> 'test'")] }, { outcome: 'failed', assertion: "status <> 'test' changes no result" }),
  work('nothing-stated', {}, { outcome: 'ran_nothing' }),
  work('crashed-no-table', { numbers: [stated('1', 'SELECT SUM(amount) FROM refunds')] }, { outcome: 'failed', crash: 'no such table' }),
  work('past-deadline', { numbers: [stated('10,000,000', 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 10000000) SELECT count(*) FROM c')], deadline: DEADLINE }, { outcome: 'overran' }),
];

function generate(random: Random): SlotCase[] {
  const amounts = Array.from({ length: random.int(1, 8) }, () => random.int(0, 100_000));
  const sql = `CREATE TABLE orders (id INTEGER PRIMARY KEY, status TEXT NOT NULL, amount INTEGER NOT NULL); INSERT INTO orders VALUES ${amounts.map((a, i) => `(${i + 1}, 'paid', ${a})`).join(', ')};`;
  const total = amounts.reduce((s, a) => s + a, 0);
  const off = total + random.int(1, 9);
  const seeded = (i: number, numbers: StatedNumber[], expected: Expected): SlotCase =>
    ({ id: `seeded-${i}`, part: 'seeded', input: { sql, numbers, added: [], deadline: LONG } as unknown as SlotCase['input'], expected: expected as unknown as SlotCase['expected'] });
  return [
    seeded(1, [stated(total.toLocaleString('en-US'))], { outcome: 'passed' }),
    seeded(2, [stated(off.toLocaleString('en-US'))], { outcome: 'failed', assertion: `states ${off.toLocaleString('en-US')}, and its query returns ${total.toLocaleString('en-US')}` }),
  ];
}

// ---- The judge.

const hold = holding(RULES, "the numbers'", 'says');

function* judge(fill: NumbersFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const w = c.input as unknown as Work;
  const checkout = mkdtempSync(join(tmpdir(), 'deep-numbers-'));
  try {
    const db = new DatabaseSync(join(checkout, DB));
    db.exec(w.sql);
    db.close();
    const spec: NumbersSpec = { kind: 'numbers', runner: 'sqlite', inputs: [DB], depth: 'unit', oracle: 'code', contract: null, numbers: w.numbers, added: w.added };
    const ctx: CheckContext = { checkout, deadline: w.deadline, now: () => Date.now() };
    const started = Date.now();
    const answer = yield () => fill.run(spec, ctx);
    hold(answer, c.expected as unknown as Expected, w.deadline, Date.now() - started);
  } finally {
    rmSync(checkout, { recursive: true, force: true });
  }
}

export function numbersKit(reference: () => NumbersFill): SlotKitImpl<NumbersFill> {
  return { slot: SLOT, fills: 'one', revision: 1, rules: rulesOf(RULES), fixtures: FIXED, planted: plantedRuns(RULES, reference(), LONG), clean: () => [reference()], generate, judge };
}
