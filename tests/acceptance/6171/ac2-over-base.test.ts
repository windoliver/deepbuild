import { expect, it } from 'vitest';
import { openWorld, said, shown } from '../1922/helpers.ts';
import { ASSET_TOOLS, baseWithPixelEncoderInMeshAndSameVersions, installAndListUnqualified, mustInstallBase } from './helpers.ts';

it('AC2 deep install packages/jobs/asset-tools in a test hub that already qualified the base commit\'s asset-tools qualifies every tool its manifest declares', async () => {
  const w = await openWorld();
  await mustInstallBase(w);
  const { ran, unqualified } = await installAndListUnqualified(w, ASSET_TOOLS);
  expect(ran.code, shown(ran)).toBe(0);
  expect(unqualified).toEqual([]);
}, 1_800_000);

it('AC2 planted twin: the base commit\'s asset-tools with the pixel encoder in mesh/png.mjs, its impostor fixture re-recorded and every version kept is refused over the base\'s at impostor-ring@1.0.0', async () => {
  const twin = baseWithPixelEncoderInMeshAndSameVersions();
  const w = await openWorld();
  await mustInstallBase(w);
  const { ran } = await installAndListUnqualified(w, twin);
  expect(ran.code, shown(ran)).not.toBe(0);
  expect(said(ran)).toContain('impostor-ring@1.0.0');
}, 1_800_000);
