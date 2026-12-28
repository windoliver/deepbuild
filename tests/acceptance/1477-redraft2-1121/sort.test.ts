import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, describe, expect, it } from 'vitest';
import { BUILD_MS, REPO, benchmark, buildListsBench, isObject, oneMinuteLoad, shown, type Json, type JsonObject, type Load } from './bench.ts';

type Cell = number | string;
type Column = { name: string; type: 'number' | 'text'; values: Cell[] };
type Sort = { by: string; filter?: { column: string; at_least: number } };

const RUNS = 5;
const SORT_LIMIT_MS = 40;
const MILLION = 1_000_000;
const MIXED_ROWS = 20_000;
const LINE_MS = 300_000;

const scratch = mkdtempSync(join(tmpdir(), 'deep-1477-sort-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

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

const asWire = (cell: Cell): Json => (typeof cell === 'number' && !Number.isFinite(cell) ? String(cell) : cell);

function writeData(name: string, columns: Column[]): string {
  const path = join(scratch, `${name}.json`);
  writeFileSync(path, JSON.stringify({ columns: columns.map((c) => ({ name: c.name, type: c.type, values: c.values.map(asWire) })) }));
  return path;
}

function shuffledMillion(): Column[] {
  const random = seededRandom(1477);
  const values = Array.from({ length: MILLION }, (_, k) => k * 0.5 - 1000);
  for (let k = values.length - 1; k > 0; k -= 1) {
    const j = Math.floor(random() * (k + 1));
    [values[k], values[j]] = [values[j] as number, values[k] as number];
  }
  return [{ name: 'amount', type: 'number', values }];
}

function mixedColumns(): Column[] {
  const random = seededRandom(97);
  const pick = <T,>(from: T[]): T => from[Math.floor(random() * from.length)] as T;
  const numbers = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -3, -1, 0, 1, 1.5, 2, 1e300, -1e-300];
  const prefixes = ['samepref', 'samepref', 'sameprefix', 'same', '', 'Zebra', 'apple'];
  const suffixes = ['', 'a', 'b', 'aa', 'ab', 'z', '0'];
  return [
    { name: 'score', type: 'number', values: Array.from({ length: MIXED_ROWS }, () => pick(numbers)) },
    { name: 'wide', type: 'number', values: Array.from({ length: MIXED_ROWS }, () => (random() < 0.1 ? pick(numbers) : (random() - 0.5) * 1e6)) },
    { name: 'label', type: 'text', values: Array.from({ length: MIXED_ROWS }, () => `${pick(prefixes)}${pick(suffixes)}${pick(suffixes)}`) },
    { name: 'gate', type: 'number', values: Array.from({ length: MIXED_ROWS }, () => pick([...numbers, 5, 7])) },
  ];
}

function plainCompare(a: Cell, b: Cell): number {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) return Number(Number.isNaN(a)) - Number(Number.isNaN(b));
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function plainOrder(columns: Column[], sort: Sort): number[] {
  const by = columns.find((c) => c.name === sort.by) as Column;
  const gate = sort.filter ? (columns.find((c) => c.name === sort.filter?.column) as Column) : undefined;
  const atLeast = sort.filter?.at_least ?? 0;
  return by.values
    .map((_, row) => row)
    .filter((row) => gate === undefined || (gate.values[row] as number) >= atLeast)
    .sort((x, y) => plainCompare(by.values[x] as Cell, by.values[y] as Cell));
}

class SortSession {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly lines: string[] = [];
  private waiting: (() => void) | null = null;
  private stderr = '';

  constructor(bench: string, data: string) {
    this.child = spawn(bench, ['sort', '--data', data], { cwd: REPO });
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-2000);
    });
    createInterface({ input: this.child.stdout, crlfDelay: Infinity }).on('line', (line) => {
      if (line.trim() === '') return;
      this.lines.push(line);
      this.waiting?.();
    });
    this.child.on('exit', () => this.waiting?.());
  }

  send(sort: Sort): void {
    this.child.stdin.write(`${JSON.stringify({ sort })}\n`);
  }

  async next(): Promise<JsonObject> {
    if (this.lines.length === 0) {
      await new Promise<void>((resolve) => {
        // deadline: a session that stops answering fails the test instead of hanging it
        const timer = setTimeout(resolve, LINE_MS);
        this.waiting = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.waiting = null;
    }
    const line = this.lines.shift();
    expect(line, `the sort session answers a line: exit ${this.child.exitCode}, stderr ${this.stderr}`).toBeDefined();
    const answer = JSON.parse(line as string) as Json;
    expect(isObject(answer), `the sort session answers a JSON object: ${shown(answer)}`).toBe(true);
    return answer as JsonObject;
  }

  async sorted(sort: Sort): Promise<number[]> {
    this.send(sort);
    await this.next();
    const answer = await this.next();
    expect(Array.isArray(answer['order']), `the sort session gives the order: ${shown(answer)}`).toBe(true);
    return answer['order'] as number[];
  }

  close(): void {
    this.child.stdin.end();
  }
}

function firstDifference(columns: Column[], sort: Sort, got: number[], want: number[]): string | null {
  const by = columns.find((c) => c.name === sort.by) as Column;
  const at = want.findIndex((row, k) => got[k] !== row);
  if (at === -1 && got.length === want.length) return null;
  const position = at === -1 ? want.length : at;
  const gotRow = got[position];
  const wantRow = want[position];
  return `sorted by ${sort.by}${sort.filter ? ` keeping ${sort.filter.column} ≥ ${sort.filter.at_least}` : ''}: ${got.length} rows against ${want.length}; at position ${position} the table has row ${gotRow} (${shown(gotRow === undefined ? null : asWire(by.values[gotRow] as Cell))}) where a plain comparator has row ${wantRow} (${shown(wantRow === undefined ? null : asWire(by.values[wantRow] as Cell))})`;
}

describe('#1477: sorting orders a row index by typed keys', () => {
  it(
    '#1477.fd384f01 the typed sort equals a plain comparator on random columns with NaN, infinities, ties and a filter, and sorts 1,000,000 shuffled rows by a number in at most 40 ms from cold',
    async () => {
      const bench = buildListsBench();
      const mixed = mixedColumns();
      const session = new SortSession(bench, writeData('mixed', mixed));
      const ready = await session.next();
      expect(ready['rows'], `the session loads ${MIXED_ROWS} rows: ${shown(ready)}`).toBe(MIXED_ROWS);
      const sorts: Sort[] = [
        { by: 'score' },
        { by: 'wide' },
        { by: 'label' },
        { by: 'label', filter: { column: 'gate', at_least: 1 } },
        { by: 'score', filter: { column: 'gate', at_least: -1 } },
      ];
      const differences: string[] = [];
      for (const sort of sorts) {
        const difference = firstDifference(mixed, sort, await session.sorted(sort), plainOrder(mixed, sort));
        if (difference !== null) differences.push(difference);
      }
      session.close();
      expect(differences, 'the typed path gives the plain comparator’s order').toEqual([]);

      const million = shuffledMillion();
      const data = writeData('million', million);
      const sort: Sort = { by: 'amount' };
      const want = plainOrder(million, sort);
      const bn = await benchmark();
      const fingerprint = bn.fingerprint();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 0; k < RUNS; k += 1) {
        const cold = new SortSession(bench, data);
        const loaded = await cold.next();
        expect(loaded['rows'], `the session loads ${MILLION} rows: ${shown(loaded)}`).toBe(MILLION);
        const start = oneMinuteLoad();
        const mark = bn.idleMark();
        const sent = performance.now();
        cold.send(sort);
        const done = await cold.next();
        const took = performance.now() - sent;
        idle.push(bn.idleSince(mark));
        loads.push({ start, end: oneMinuteLoad() });
        expect(done['sorted'], `the first sort answers its count: ${shown(done)}`).toBe(MILLION);
        const answer = await cold.next();
        cold.close();
        expect(firstDifference(million, sort, answer['order'] as number[], want), 'the million rows come back in order').toBeNull();
        runs.push(took);
      }
      const judged = bn.judgeLimit({ limit: SORT_LIMIT_MS, runs, fingerprint, loads, idle });
      expect(judged.status, `a cold sort of 1,000,000 shuffled rows by a number against ${SORT_LIMIT_MS} ms: ${shown(judged)}`).toBe('PASS');
    },
    BUILD_MS + 900_000,
  );
});
