import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, checkCall, keyOf, objOr, referenceOf, requireGpu, runGpu, shown, sourcePass, stepsNamed, useBin, useDir,
  writeAsset,
} from './helpers.ts';
import { TWINS, TWIN_INPUTS, twin } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SIZE: [number, number] = [64, 64];

describe(`${AC[12]} a GLSL pass lowers as its WGSL twin`, () => {
  it(`${AC[12]} each of 20 GLSL fixtures (plasma, rings, value noise, a distance-field scene, a checker) lowers to its WGSL twin's canonical steps and pipeline key and matches its frame by pixel hash, coord mapped to pixel, time to t and resolution to screen_size`, () => {
    requireGpu();
    const out = dir();
    const pairs = TWINS.map((t) => ({ name: t.name, glsl: writeAsset(out, twin('glsl', t.body), 'glsl'), wgsl: writeAsset(out, twin('wgsl', t.body), 'wgsl') }));
    const replies = runGpu(gpu(), out, pairs.flatMap((p) => [
      checkCall(sourcePass(`${p.name}-glsl`, TWIN_INPUTS, p.glsl, 'glsl'), { assets: assetsOf(p.glsl), reference: { size: SIZE } }),
      checkCall(sourcePass(`${p.name}-wgsl`, TWIN_INPUTS, p.wgsl, 'wgsl'), { assets: assetsOf(p.wgsl), reference: { size: SIZE } }),
    ]));
    const failures = pairs.flatMap((p, k) => {
      const g = answered(replies[2 * k], `${p.name} in GLSL`);
      const w = answered(replies[2 * k + 1], `${p.name} in WGSL`);
      if (g['outcome'] !== 'accepted' || w['outcome'] !== 'accepted') return [`${p.name}: GLSL ${String(g['outcome'])}, WGSL ${String(w['outcome'])}: ${shown([g['issues'] ?? null, w['issues'] ?? null], 500)}`];
      const found: string[] = [];
      if (canonicalOf(g, `${p.name} in GLSL`).hash !== canonicalOf(w, `${p.name} in WGSL`).hash) found.push(`${p.name}: the GLSL source's canonical steps are not its WGSL twin's`);
      if (keyOf(g) === '' || keyOf(g) !== keyOf(w)) found.push(`${p.name}: pipeline key ${keyOf(g) || 'none'} in GLSL, ${keyOf(w) || 'none'} in WGSL`);
      referenceOf(out, g, `${p.name} in GLSL`);
      referenceOf(out, w, `${p.name} in WGSL`);
      if (objOr(g['reference'])['gpu'] !== objOr(w['reference'])['gpu']) found.push(`${p.name}: the GLSL frame's pixel hash is not its WGSL twin's`);
      return found;
    });
    expect(failures, failures.join('\n')).toEqual([]);
    const first = canonicalOf(answered(replies[0], `${pairs[0]!.name} in GLSL`), pairs[0]!.name);
    expect(['pixel@1', 't@1', 'screen_size@1'].filter((op) => stepsNamed(first.steps, op).length === 0), `coord lowers to pixel, the time input to t and the resolution input to screen_size: ${shown(first.steps, 800)}`).toEqual([]);
  }, TIMEOUT);
});
