import { expect, it } from 'vitest';
import {
  AC, CLIPS, FAITHFUL, SKIN, TIMEOUT, clipOf, numbers, oracleComparison, reasonOf, rowOf, runImport, said, shippedFixture, verdictOf, worldWith,
} from './helpers.ts';

const GRID = Array.from({ length: 38 }, (_, k) => k / 30);

it(`${AC[8]} each 1.25 s clip imported at 30 fps keys the grid up to 1.2333 s and a last key at 1.25 s; the lane accepts both and compares only the grid's`, () => {
  const row = rowOf(runImport(worldWith([shippedFixture(SKIN)], FAITHFUL)), SKIN);
  expect(verdictOf(row), said(row)).toBe('PASS');
  expect(verdictOf(oracleComparison(row, 'clips'))).toBe('PASS');
  for (const name of CLIPS) {
    const clip = clipOf(row, name);
    expect(verdictOf(clip), `${name}: ${reasonOf(clip)}`).toBe('PASS');
    const times = numbers(clip['times'], `${name}'s imported key times`);
    expect(times.length, `${name} has 38 grid keys and the last at 1.25 s`).toBe(39);
    [...GRID, 1.25].forEach((t, i) => expect(times[i], `${name}'s key ${i}`).toBeCloseTo(t, 9));
    expect(times[37], `${name}'s last grid key`).toBeCloseTo(1.2333, 4);
    const compared = numbers(clip['compared'], `${name}'s compared times`);
    expect(compared.length).toBe(10);
    for (const t of compared) expect(GRID.includes(t), `${name} compares ${t}, a grid key up to 1.2333 s`).toBe(true);
    expect(compared, `${name} never compares the 1.25 s key`).not.toContain(1.25);
  }
}, TIMEOUT);

it(`${AC[8]} planted keys-off-grid: an importer whose keys sit 1e-4 s off the grid makes each clip INCONCLUSIVE naming it, and no off-grid time is compared`, () => {
  const row = rowOf(runImport(worldWith([shippedFixture(SKIN)], { ...FAITHFUL, off_grid: 1e-4 })), SKIN);
  expect(verdictOf(row), said(row)).toBe('INCONCLUSIVE');
  const clips = oracleComparison(row, 'clips');
  expect(verdictOf(clips)).toBe('INCONCLUSIVE');
  expect(reasonOf(clips)).toMatch(/^off_grid: /);
  for (const name of CLIPS) {
    const clip = clipOf(row, name);
    expect(verdictOf(clip), `${name}: ${reasonOf(clip)}`).toBe('INCONCLUSIVE');
    expect(reasonOf(clip)).toMatch(new RegExp(`^off_grid: ${name}\\b`));
    expect(numbers(clip['compared'], `${name}'s compared times`), `${name} has no key on the grid, so no time of it is compared`).toEqual([]);
  }
}, TIMEOUT);
