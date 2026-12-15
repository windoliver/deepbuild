import { afterAll, describe, expect, it } from 'vitest';
import { nodesOf } from '../124/helpers.ts';
import {
  HUB_PLANT, ROWS, ROWS_10K, SCALE, SIZE, cleanup, debugDrive, drawnOf, onList, requireMacos, rowSet, rowsOnScreen,
  rowsOverScreen, sessionId, type Obj, type Report, type Row,
} from '../1482/helpers.ts';

afterAll(cleanup, 60_000);
const LONG = 3_600_000;
const WHEELS = 6;
const WINDOW: [number, number] = [SIZE[0] * SCALE, SIZE[1] * SCALE];

let ids = 0;
const nextId = (): string => `01KB1482W${String(++ids).padStart(17, '0')}`;
const indexOf = (row: Row): number => Number(row.id.slice(row.id.length - 18));

function rowsMeetingWindow(snapshot: Obj): number {
  return nodesOf(snapshot)
    .map((n) => n as { id?: unknown; bounds?: number[] })
    .filter((n) => typeof n.id === 'string' && /^session:[^:]+$/.test(n.id) && Array.isArray(n.bounds) && n.bounds[2]! > 0 && n.bounds[3]! > 0)
    .filter((n) => n.bounds![0]! < WINDOW[0] && n.bounds![1]! < WINDOW[1] && n.bounds![0]! + n.bounds![2]! > 0 && n.bounds![1]! + n.bounds![3]! > 0)
    .length;
}
const middleOf = (rows: Row[]): Row => {
  expect(rows.length, `the window shows rows to act on: ${rows.map((r) => r.id).join(', ')}`).toBeGreaterThanOrEqual(3);
  return rows[Math.floor(rows.length / 2)]!;
};

interface Judged { step: number; what: string; shown: number }
interface Built { report: Report; judged: Judged[] }

async function buildTheList(rows: number, hub?: string): Promise<Built> {
  requireMacos();
  const { r, rows: first } = await onList({ bin: debugDrive(), rows, hub, launch: { read_back: 'off' } });
  try {
    await r.settle();
    const tall = middleOf(first).bounds[3] / SCALE;
    const judged: Judged[] = [];
    let onScreen = first;
    for (let k = 1; k <= WHEELS; k++) {
      await r.wheel(middleOf(onScreen).id, tall, 1);
      const step = r.steps;
      const snapshot = await r.see();
      onScreen = rowsOnScreen(snapshot);
      judged.push({ step, what: `wheel ${k} down the list`, shown: rowsMeetingWindow(snapshot) });
    }
    const renamed = indexOf(middleOf(onScreen));
    await r.feed(sessionId(renamed), rowSet(nextId(), renamed, { title: `Row ${String(renamed).padStart(5, '0')}, renamed` }));
    const step = r.steps;
    judged.push({ step, what: `the title of row ${renamed} changes`, shown: rowsMeetingWindow(await r.see()) });
    return { report: await r.close(), judged };
  } finally {
    await r.stop();
  }
}

const overScreen = (b: Built): string[] => b.judged.flatMap((j) => rowsOverScreen(drawnOf(b.report, [j.step]), j.shown).map((p) => `${j.what}: ${p}`));
const builtPerFrame = (b: Built): { what: string; rows: number; elements: number }[] =>
  b.judged.flatMap((j) => drawnOf(b.report, [j.step]).map((f) => ({ what: j.what, rows: f.rows, elements: f.elements })));

describe('#1482 AC11 on journeys whose frames build the list', () => {
  it('AC11 wheeling down the list and a row\'s title changing build rows in their frames, the same rows and elements at 10,000 rows as at 1,000, and no frame builds more rows than the window shows', async () => {
    const small = await buildTheList(ROWS);
    const big = await buildTheList(ROWS_10K);
    const wheels = small.judged.filter((j) => j.what.startsWith('wheel'));
    for (const j of wheels) {
      const drawn = drawnOf(small.report, [j.step]);
      expect(drawn.length, `${j.what} moved the list, which the window draws`).toBeGreaterThanOrEqual(1);
      expect(Math.max(0, ...drawn.map((f) => f.rows)), `${j.what} built the list's rows in view: a count that reads 0 proves nothing`).toBeGreaterThan(0);
    }
    console.log(`AC11 rows built at 1,000: ${JSON.stringify(builtPerFrame(small).slice(0, 8))}; rows shown ${small.judged.map((j) => j.shown).join(', ')}`);
    expect(big.judged.map((j) => j.shown), 'the window shows as many rows at both lengths, step for step').toEqual(small.judged.map((j) => j.shown));
    expect(builtPerFrame(big), 'frame for frame, the same rows and elements at 10,000 rows as at 1,000').toEqual(builtPerFrame(small));
    expect(overScreen(small), 'at 1,000 rows').toEqual([]);
    expect(overScreen(big), 'at 10,000 rows').toEqual([]);
  }, LONG);

  it('AC11 a planted list that builds a row out of view fails on wheeling down the list and a title changing, naming the count', async () => {
    const planted = await buildTheList(ROWS, HUB_PLANT.buildsRowOutOfView);
    const problems = overScreen(planted);
    console.log(`AC11 planted: ${problems.slice(0, 2).join('; ')}`);
    expect(problems.length, 'frames built a row the window doesn\'t show').toBeGreaterThan(0);
    expect(problems[0], 'naming the count').toMatch(/built \d+ rows; \d+ are on screen/);
  }, LONG);
});
