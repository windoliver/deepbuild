import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, GLOBAL_OPTIONS, SETTINGS, SIDECAR, TIMEOUT, clipsOf, gltfPath, importsIn, nameOf, obj, oracleOf, readJson, reasonOf, requestsSent, rowOf,
  runImport, said, setPlan, shippedFixture, shippedImportFixtures, sidecarPath, verdictOf, worldWith,
} from './helpers.ts';

it(`${AC[5]} each shipped import fixture's sidecar pins the gated options, the importer is sent it whole on every import, and the lane records the values applied`, () => {
  const fixtures = shippedImportFixtures();
  for (const fixture of fixtures) expect(readJson(sidecarPath(gltfPath(fixture))), `${nameOf(fixture)}'s sidecar`).toEqual(SIDECAR);

  const w = worldWith(fixtures, FAITHFUL);
  const record = runImport(w);
  const imports = importsIn(requestsSent(w.importer));
  for (const fixture of fixtures) {
    expect(imports.some((r) => r['fixture'] === nameOf(fixture) && r['variant'] === 'own'), `${nameOf(fixture)} is imported`).toBe(true);
  }
  for (const request of imports) expect(request['settings'], `the settings sent with ${String(request['fixture'])} (${String(request['variant'])})`).toEqual(SIDECAR);

  for (const fixture of fixtures) {
    const row = rowOf(record, nameOf(fixture));
    expect(verdictOf(row), said(row)).toBe('PASS');
    const oracle = oracleOf(row);
    expect(oracle['settings'], `${nameOf(fixture)}'s recorded settings`).toEqual(SIDECAR);
    const applied = obj(oracle['applied'], `${nameOf(fixture)}'s recorded applied values`);
    for (const option of GLOBAL_OPTIONS) expect(applied[option], `${nameOf(fixture)} applied ${option}`).toEqual(SIDECAR[option]);
    const perClip = Object.fromEntries(clipsOf(row).map((c) => [String(c['name']), { key_optimization: false, key_compression: false }]));
    expect(applied['animations'], `${nameOf(fixture)}'s per-animation values`).toEqual(perClip);
  }
}, TIMEOUT);

it(`${AC[5]} planted bake-rate-15: an importer that applies a bake rate of 15 makes the settings fixture INCONCLUSIVE naming bake_fps, with 15 recorded`, () => {
  const row = rowOf(runImport(worldWith([shippedFixture(SETTINGS)], { ...FAITHFUL, force: { bake_fps: 15 } })), SETTINGS);
  expect(verdictOf(row), said(row)).toBe('INCONCLUSIVE');
  expect(reasonOf(row)).toMatch(/^settings_differ: bake_fps\b/);
  expect(obj(oracleOf(row)['applied'], 'the recorded applied values')['bake_fps']).toBe(15);
}, TIMEOUT);

it(`${AC[5]} planted new-option: an option the importer's previous lane run didn't report makes the fixture INCONCLUSIVE naming it, and the run after, with the same options, doesn't`, () => {
  const w = worldWith([shippedFixture(SETTINGS)], FAITHFUL);
  const before = rowOf(runImport(w), SETTINGS);
  expect(verdictOf(before), said(before)).toBe('PASS');

  setPlan(w.importer, { ...FAITHFUL, extra_options: ['import/extra_cameras'] });
  const added = rowOf(runImport(w), SETTINGS);
  expect(verdictOf(added), said(added)).toBe('INCONCLUSIVE');
  expect(reasonOf(added)).toMatch(/^new_option: import\/extra_cameras/);

  const after = rowOf(runImport(w), SETTINGS);
  expect(verdictOf(after), `the option is known now: ${said(after)}`).toBe('PASS');
}, TIMEOUT);
