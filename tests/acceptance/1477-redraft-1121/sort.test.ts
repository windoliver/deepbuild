import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fiveTimedRuns, jsonLines, judgeTimed, msToFirstSort, runBench, skipOffMac, type Json, type Obj } from './helpers.ts';

const dir = mkdtempSync(join(tmpdir(), 'deep-1477-redraft-1121-sort-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Cell = number | string;
interface Column { name: string; type: 'number' | 'text'; values: Cell[] }

function writeData(name: string, columns: Column[]): string {
  const file = join(dir, `${name}.json`);
  const asJson = (v: Cell): Json => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v);
  writeFileSync(file, JSON.stringify({ columns: columns.map((c) => ({ ...c, values: c.values.map(asJson) })) }));
  return file;
}

function shuffledNumbers(rows: number): number[] {
  const random = seededRandom(1477);
  const values = Array.from({ length: rows }, (_, i) => i);
  for (let i = rows - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j]!, values[i]!];
  }
  return values;
}

function plainCompare(x: Cell, y: Cell): number {
  if (typeof x === 'number' && typeof y === 'number') {
    if (Number.isNaN(x) || Number.isNaN(y)) return Number(Number.isNaN(x)) - Number(Number.isNaN(y));
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return x < y ? -1 : x > y ? 1 : 0;
}

function randomColumns(rows: number): Column[] {
  const random = seededRandom(97);
  const special = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0];
  const number = (): number => (random() < 0.1 ? special[Math.floor(random() * special.length)]! : Math.floor(random() * 50) - 25 + (random() < 0.3 ? 0.5 : 0));
  const words = ['', 'a', 'ab', 'b', 'zz'];
  const text = (): string => (random() < 0.5 ? 'sameprefix' : random() < 0.5 ? 'samepre' : 'same') + words[Math.floor(random() * words.length)]!;
  return [
    { name: 'score', type: 'number', values: Array.from({ length: rows }, number) },
    { name: 'weight', type: 'number', values: Array.from({ length: rows }, number) },
    { name: 'label', type: 'text', values: Array.from({ length: rows }, text) },
  ];
}

function plainOrder(columns: Column[], by: string, filter?: { column: string; at_least: number }): number[] {
  const values = columns.find((c) => c.name === by)!.values;
  const kept = filter ? columns.find((c) => c.name === filter.column)!.values : undefined;
  const rows = values.map((_, i) => i).filter((i) => kept === undefined || (kept[i] as number) >= filter!.at_least);
  return rows.sort((a, b) => plainCompare(values[a]!, values[b]!));
}

function firstDifference(expected: number[], got: Json): string | null {
  if (!Array.isArray(got)) return `the order is ${JSON.stringify(got)?.slice(0, 200)}, not a list of rows`;
  for (let i = 0; i < Math.max(expected.length, got.length); i++)
    if (expected[i] !== got[i]) return `at position ${i} the plain comparator puts data row ${expected[i]} and the typed path data row ${got[i]} (${expected.length} rows expected, ${got.length} given)`;
  return null;
}

describe('#1477 sorting orders a row index', () => {
  it('#1477.fd384f01 sorting 1,000,000 shuffled rows by a number takes at most 40 ms from cold', async (ctx) => {
    skipOffMac(ctx);
    const data = writeData('million', [{ name: 'n', type: 'number', values: shuffledNumbers(1_000_000) }]);
    const timed = await fiveTimedRuns(async () => {
      const { ms, sorted } = await msToFirstSort(data, { sort: { by: 'n' } });
      expect(sorted, 'the sort orders every one of the 1,000,000 rows').toBe(1_000_000);
      return ms;
    });
    judgeTimed(ctx, 'ms to sort 1,000,000 shuffled rows by a number, first sort of a fresh process', 40, timed);
  },
  // deadline: the bench build and five fresh processes each loading 1,000,000 rows
  2_400_000);

  it('#1477.fd384f01 the typed path orders random columns with NaN, infinities, ties, text with shared prefixes and a filter as a plain stable comparator does', (ctx) => {
    skipOffMac(ctx);
    const columns = randomColumns(300_000);
    const data = writeData('random', columns);
    const sorts: { by: string; filter?: { column: string; at_least: number } }[] = [
      { by: 'score' },
      { by: 'score', filter: { column: 'weight', at_least: 0 } },
      { by: 'label' },
      { by: 'label', filter: { column: 'score', at_least: -3 } },
    ];
    const said = jsonLines(runBench(['sort', '--data', data], sorts.map((sort) => `${JSON.stringify({ sort })}\n`).join('')));
    const orders = said.filter((line: Obj) => 'order' in line).map((line: Obj) => line['order']!);
    expect(orders.length, 'one order for each sort').toBe(sorts.length);
    sorts.forEach((sort, k) => {
      const wrong = firstDifference(plainOrder(columns, sort.by, sort.filter), orders[k]!);
      expect(wrong, `sorting by ${sort.by}${sort.filter ? ` keeping ${sort.filter.column} >= ${sort.filter.at_least}` : ''}`).toBeNull();
    });
  },
  // deadline: the bench build and one session of four sorts over 300,000 rows
  2_400_000);
});
