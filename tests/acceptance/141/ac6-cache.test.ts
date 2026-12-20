import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, SIDECAR, SKIN, TIMEOUT, clipsOf, copiedFixture, gltfPath, importsIn, numbers, oracleOf, reasonOf, requestsSent, rowOf, runImport, said,
  setPlan, sidecarPath, verdictOf, world, writeSuite, type JsonObject, type World,
} from './helpers.ts';

function runCounting(w: World): { row: JsonObject; imports: JsonObject[] } {
  const before = requestsSent(w.importer).length;
  const row = rowOf(runImport(w), SKIN);
  return { row, imports: importsIn(requestsSent(w.importer).slice(before)) };
}
const cacheOf = (row: JsonObject): string => String(oracleOf(row)['cache']);
const keyOf = (row: JsonObject): string => String(oracleOf(row)['key']);

it(`${AC[6]} a sidecar at bake rate 24 misses the cache and moves every compared time onto the 1/24 s grid, the same sidecar and importer version hit it next run, and planted importer-version-bumped misses it`, () => {
  const w = world(FAITHFUL);
  const fixture = copiedFixture(w, SKIN, SIDECAR);
  writeSuite(w, [fixture]);

  const at30 = runCounting(w);
  expect(verdictOf(at30.row), said(at30.row)).toBe('PASS');
  expect(cacheOf(at30.row)).toBe('miss');

  writeFileSync(sidecarPath(gltfPath(fixture)), JSON.stringify({ ...SIDECAR, bake_fps: 24 }));
  const at24 = runCounting(w);
  expect(verdictOf(at24.row), said(at24.row)).toBe('PASS');
  expect(cacheOf(at24.row), 'a new bake rate misses the cache').toBe('miss');
  expect(keyOf(at24.row)).not.toBe(keyOf(at30.row));
  expect(at24.imports.length, 'the miss imports again').toBeGreaterThan(0);
  for (const request of at24.imports) expect(request['settings'], 'the importer is asked for 24 fps').toEqual({ ...SIDECAR, bake_fps: 24 });
  const all: number[] = [];
  for (const clip of clipsOf(at24.row)) {
    const name = String(clip['name']);
    expect(verdictOf(clip), `${name}: ${reasonOf(clip)}`).toBe('PASS');
    const compared = numbers(clip['compared'], `${name}'s compared times`);
    expect(compared.length, `${name} compares ten times`).toBe(10);
    for (const t of compared) expect(Math.round(t * 24) / 24, `${name} compares ${t}, which is k ÷ 24`).toBe(t);
    all.push(...compared);
  }
  expect(all.some((t) => Math.round(t * 30) / 30 !== t), 'the compared times left the 1/30 s grid').toBe(true);

  const again = runCounting(w);
  expect(cacheOf(again.row), 'the same sidecar and importer version hit the cache').toBe('hit');
  expect(keyOf(again.row)).toBe(keyOf(at24.row));
  expect(again.imports, 'a hit sends no import').toEqual([]);
  expect(verdictOf(again.row), said(again.row)).toBe('PASS');

  setPlan(w.importer, { ...FAITHFUL, version: '1.1' });
  const bumped = runCounting(w);
  expect(cacheOf(bumped.row), 'another importer version misses the cache').toBe('miss');
  expect(keyOf(bumped.row)).not.toBe(keyOf(at24.row));
  expect(bumped.imports.length, 'the miss imports again').toBeGreaterThan(0);
}, TIMEOUT);
