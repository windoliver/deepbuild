import { expect, it } from 'vitest';
import { openWorld, said, shown } from '../1922/helpers.ts';
import { ASSET_TOOLS, assetToolsWithImpostorFixtureDeflatedElsewhere, IMPOSTOR_FIXTURE, installAndListUnqualified } from './helpers.ts';

it('AC2 deep install packages/jobs/asset-tools in a fresh test hub on this node qualifies every tool its manifest declares', async () => {
  const w = await openWorld();
  const { ran, unqualified } = await installAndListUnqualified(w, ASSET_TOOLS);
  expect(ran.code, shown(ran)).toBe(0);
  expect(unqualified).toEqual([]);
}, 1_800_000);

it('AC2 planted twin: asset-tools whose impostor fixture holds the atlas hash another deflate writes is refused at the impostor tool at l-shape-4', async () => {
  const twin = assetToolsWithImpostorFixtureDeflatedElsewhere();
  expect(twin.elsewhere, 'the planted atlas hash is the checked-in one, so the twin plants nothing').not.toBe(twin.recorded);
  const w = await openWorld();
  const { ran, unqualified } = await installAndListUnqualified(w, twin.folder);
  expect(ran.code, shown(ran)).not.toBe(0);
  expect(said(ran)).toMatch(/impostor-ring@\d+\.\d+\.\d+/);
  expect(said(ran)).toContain(IMPOSTOR_FIXTURE);
  expect(unqualified.length).toBeGreaterThan(0);
}, 1_800_000);
