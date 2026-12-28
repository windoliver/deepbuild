import { describe, expect, it } from 'vitest';
import {
  AC, FX_DIR, FX_ID, TIMEOUT, DARK_SKY, answered, assetsOf, box, canonicalOf, checkCall, clone, coreColor, firstDifference, frameOf, ortho, packItem,
  objOr, pipelinesOf, pngAsset, referenceOf, requireGpu, runGpu, sceneDoc, shown, sourcePass, stepLine, textureAsset, unlit, useBin, useDir, view3dCall,
  writeAsset, writeJson, asItem, type Asset, type JsonObject, type Planted,
} from './helpers.ts';
import { LEVELS_FIXTURE, LEVELS_WGSL, fxLevels, levelsFixturePixel } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

function levelsSourceOp(source: Asset, src: JsonObject): JsonObject {
  const shipped = fxLevels();
  const inputs = clone(shipped['inputs'] as JsonObject);
  inputs['src'] = src;
  return sourcePass('levels-in-the-subset', inputs, source, 'wgsl', { cost: shipped['cost']!, resolution: 'full' });
}

function levelsFailures(out: string, shipped: JsonObject | undefined, lowered: JsonObject | undefined): string[] {
  const a = answered(shipped, 'fx@1\'s fx.levels@1');
  const b = answered(lowered, 'fx.levels@1 in the subset');
  if (a['outcome'] !== 'accepted') return [`fx@1's fx.levels@1 is not accepted: ${shown(a['issues'], 600)}`];
  if (b['outcome'] !== 'accepted') return [`fx.levels@1 written in the subset is not accepted: ${shown(b['issues'], 600)}`];
  const ca = canonicalOf(a, 'fx@1\'s fx.levels@1');
  const cb = canonicalOf(b, 'fx.levels@1 in the subset');
  const failures: string[] = [];
  if (ca.hash !== cb.hash) {
    const k = firstDifference(ca, cb);
    failures.push(`the source lowers to canonical hash ${cb.hash}, not the shipped graph's ${ca.hash}; the first step that differs is step ${k}: fx@1's ${stepLine(ca.steps[k])}, the source's ${stepLine(cb.steps[k])}`);
  }
  referenceOf(out, a, 'fx@1\'s fx.levels@1');
  referenceOf(out, b, 'fx.levels@1 in the subset');
  const pa = String(objOr(a['reference'])['gpu']);
  const pb = String(objOr(b['reference'])['gpu']);
  if (pa !== pb) failures.push(`on the levels fixture the shipped graph's pixels hash to ${pa} and the source's to ${pb}`);
  return failures;
}

function levelsRun(planted?: Planted): { out: string; replies: JsonObject[] } {
  const out = dir();
  const fixture = pngAsset(out, LEVELS_FIXTURE.size[0], LEVELS_FIXTURE.size[1], levelsFixturePixel);
  const source = writeAsset(out, LEVELS_WGSL, 'wgsl');
  const shipped = fxLevels();
  (shipped['inputs'] as JsonObject)['src'] = textureAsset(fixture);
  const extra = { assets: assetsOf(fixture, source), reference: { size: [...LEVELS_FIXTURE.size] } };
  return { out, replies: runGpu(gpu(), out, [checkCall(shipped, extra), checkCall(levelsSourceOp(source, textureAsset(fixture)), extra)], planted) };
}

function figure(out: string, withSource: boolean, source: Asset): string {
  const items: Record<string, JsonObject> = { cam: ortho(256, 32), sky: DARK_SKY };
  for (let k = 0; k < 8; k++) {
    items[`grey${k}`] = unlit([k / 7, k / 7, k / 7]);
    items[`step${k}`] = box([0.9, 3, 0.1], [-3.5 + k, 0, 0], { material: `grey${k}` });
  }
  items['levels'] = packItem('pass', 'fx.levels@1', { chain: 'effects', order: 'a0', resolution: 'full' });
  if (withSource) items['levels_source'] = asItem(levelsSourceOp(source, coreColor));
  return writeJson(out, `levels-${withSource ? 'both' : 'one'}.json`, sceneDoc(`levels-${withSource ? 'both' : 'one'}-205`, [256, 128], items, { packs: [`${FX_ID}@1.0.0`] }));
}

describe(`${AC[1]} fx.levels@1 in the subset lowers to the shipped graph`, () => {
  it(`${AC[1]} fx.levels@1 written in the subset lowers to steps whose canonical hash equals fx@1's graph, and the two give one pixel hash on the levels fixture`, () => {
    requireGpu();
    const { out, replies } = levelsRun();
    const failures = levelsFailures(out, replies[0], replies[1]);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a figure that uses fx.levels@1 by name and the same graph in the subset holds no more operator pipelines than one that uses fx.levels@1 alone`, () => {
    requireGpu();
    const counts = [false, true].map((withSource) => {
      const out = dir();
      const source = writeAsset(out, LEVELS_WGSL, 'wgsl');
      const reply = runGpu(gpu(), out, [view3dCall(figure(out, withSource, source), [256, 128], { packs: [{ id: FX_ID, dir: FX_DIR }], assets: assetsOf(source) })])[0];
      frameOf(reply, withSource ? 'the figure with both' : 'the figure with fx.levels@1 alone');
      const keys = pipelinesOf(reply);
      expect(keys.length, `the figure reports the operator pipelines its session holds: ${shown(reply?.['operator_pipelines'])}`).toBeGreaterThan(0);
      return keys.length;
    });
    expect(counts[1], `fx.levels@1 and its subset twin together hold ${counts[1]} operator pipelines, fx.levels@1 alone ${counts[0]}`).toBe(counts[0]);
  }, TIMEOUT);

  it(`${AC[1]} the planted lowering drops_clamp, which drops the clamp on the input range, gives another canonical hash and fails, naming the first step that differs`, () => {
    requireGpu();
    const { out, replies } = levelsRun('drops_clamp');
    const failures = levelsFailures(out, replies[0], replies[1]);
    expect(failures.length, 'the planted lowering drops_clamp fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => /the first step that differs is step \d+/.test(f) && f.includes('clamp@1')), `a failure names the first step that differs, fx@1's clamp:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
