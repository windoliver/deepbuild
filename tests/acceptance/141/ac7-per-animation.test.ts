import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, SETTINGS, TIMEOUT, arr, comparisonsListed, gltfPath, obj, oracleComparison, oracleOf, readJson, reasonOf, rowOf, runImport, said,
  shippedFixture, sidecarPath, verdictOf, worldWith, type JsonObject,
} from './helpers.ts';

const clipNames = (fixture: JsonObject): string[] => arr(readJson(gltfPath(fixture))['animations'], `${SETTINGS}'s animations`).map((a) => String(obj(a, 'an animation')['name'])).sort();
const perAnimation = (row: JsonObject): JsonObject => obj(obj(oracleOf(row)['applied'], 'the recorded applied values')['animations'], 'the per-animation applied values');

it(`${AC[7]} the settings fixture's sidecar pins key optimization and compression off, and the lane reads both back for each animation`, () => {
  const settings = shippedFixture(SETTINGS);
  expect(comparisonsListed(settings)).toContain('clips');
  const sidecar = readJson(sidecarPath(gltfPath(settings)));
  expect(sidecar['key_optimization'], 'the sidecar turns key optimization off').toBe(false);
  expect(sidecar['key_compression'], 'the sidecar turns key compression off').toBe(false);
  const names = clipNames(settings);
  expect(names.length, `${SETTINGS} has animations`).toBeGreaterThan(0);

  const row = rowOf(runImport(worldWith([settings], FAITHFUL)), SETTINGS);
  expect(verdictOf(row), said(row)).toBe('PASS');
  expect(verdictOf(oracleComparison(row, 'clips'))).toBe('PASS');
  expect(perAnimation(row), 'both options read back for each animation').toEqual(Object.fromEntries(names.map((n) => [n, { key_optimization: false, key_compression: false }])));
}, TIMEOUT);

it(`${AC[7]} planted optimizer-on: an importer that keeps key optimization on makes the clips comparison INCONCLUSIVE naming key_optimization, never PASS or FAIL`, () => {
  const settings = shippedFixture(SETTINGS);
  const row = rowOf(runImport(worldWith([settings], { ...FAITHFUL, force: { key_optimization: true } })), SETTINGS);
  const clips = oracleComparison(row, 'clips');
  expect(verdictOf(clips), said(row)).toBe('INCONCLUSIVE');
  expect(reasonOf(clips)).toMatch(/^settings_differ: .*\bkey_optimization\b/);
  expect(verdictOf(row), said(row)).toBe('INCONCLUSIVE');
  for (const kept of ['counts', 'hierarchy', 'physics']) expect(verdictOf(oracleComparison(row, kept)), `${kept} reads no per-animation option`).toBe('PASS');
  for (const [name, values] of Object.entries(perAnimation(row))) expect(obj(values, name)['key_optimization'], `${name}'s recorded key_optimization`).toBe(true);
}, TIMEOUT);
