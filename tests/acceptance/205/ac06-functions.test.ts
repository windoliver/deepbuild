import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, channel, checkCall, clone, errorsOf, pngAsset, referenceOf, requireGpu, runGpu, said, shown, textureAsset, useBin, useDir,
  type JsonObject, type Planted,
} from './helpers.ts';
import {
  ADD_FN, ADD_STEP, BANDS, DEPTH, EDGE_CALL, addPack, callerPass, cel, cyclePack, depthPack, edgeCaller, exactCaller, outline, toonManifest, writePack,
} from './packs.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SIZE: [number, number] = [64, 64];
const namesStep = (issue: JsonObject, id: string): boolean => {
  const s = issue['step'];
  return typeof s === 'string' && (s === id || s.endsWith(`/${id}`) || s.endsWith(`.${id}`));
};

function exactFailures(reply: JsonObject | undefined): string[] {
  const r = answered(reply, 'the exact operator that calls x.addf@1');
  if (r['outcome'] !== 'refused') return [`${ADD_FN}: an exact operator that calls it is ${String(r['outcome'])}, though its step ${ADD_STEP} is an f32 add`];
  const named = errorsOf(r, 'not_exact').filter((i) => said(i, ADD_FN, ADD_STEP));
  return named.length ? [] : [`${ADD_FN}: the exact operator that calls it is refused, but no not_exact names ${ADD_FN} and its step ${ADD_STEP}: ${shown(r['issues'], 600)}`];
}

function exactRun(planted?: Planted): string[] {
  const out = dir();
  const packs = [{ id: 'deepbuild/x', dir: writePack(out, 'x-1.0.0', addPack()) }];
  return exactFailures(runGpu(gpu(), out, [checkCall(exactCaller(), { packs })], planted)[0]);
}

describe(`${AC[6]} step functions`, () => {
  it(`${AC[6]} toon.ramp@1 gives the same band bit for bit from toon.cel@1 and toon.outline@1; a ddx function called from compute is operator_kind_rule naming the call; a.f@1 → a.g@1 → a.f@1 is operator_cycle naming both; 5 deep is operator_limit; an exact operator calling one f32 add is not_exact naming the function and the step`, () => {
    requireGpu();
    const out = dir();
    const toon = [{ id: 'deepbuild/toon', dir: writePack(out, 'toon-1.0.0', toonManifest()) }];
    const cycle = [{ id: 'deepbuild/a', dir: writePack(out, 'a-1.0.0', cyclePack()) }];
    const depth = [{ id: 'deepbuild/d', dir: writePack(out, 'd-1.0.0', depthPack()) }];
    const checker = pngAsset(out, SIZE[0], SIZE[1], (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    const outlined = outline();
    (outlined['inputs'] as JsonObject)['src'] = textureAsset(checker);
    const replies = runGpu(gpu(), out, [
      checkCall(cel('pack'), { packs: toon, reference: { size: SIZE } }),
      checkCall(outlined, { packs: toon, assets: assetsOf(checker), reference: { size: SIZE } }),
      checkCall(edgeCaller(), { packs: toon }),
      checkCall(callerPass('calls-a-f', 'a.f@1'), { packs: cycle }),
      checkCall(callerPass('calls-a-h', 'a.h@1'), { packs: cycle }),
      checkCall(callerPass('calls-d-f1', DEPTH[0]!), { packs: depth }),
      checkCall(callerPass('calls-d-f2', DEPTH[1]!), { packs: depth }),
    ]);
    const [celR, outlineR, edgeR, cycleR, selfR, fiveR, fourR] = replies.map((r, k) => answered(r, `call ${k}`));

    expect([celR!['outcome'], outlineR!['outcome']], `toon.cel@1 and toon.outline@1 check: ${shown([celR!['issues'] ?? null, outlineR!['issues'] ?? null])}`).toEqual(['accepted', 'accepted']);
    const a = referenceOf(out, celR, 'toon.cel@1');
    const b = referenceOf(out, outlineR, 'toon.outline@1');
    const differ: string[] = [];
    const seen = new Set<number>();
    for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
      const p = channel(a, x, y, 0); const q = channel(b, x, y, 0);
      seen.add(p);
      if (!Object.is(p, q)) differ.push(`(${x}, ${y}): ${p} from toon.cel@1, ${q} from toon.outline@1`);
    }
    expect(differ.slice(0, 8), `toon.ramp@1 returns the same band bit for bit through both callers (${differ.length} pixels differ)`).toEqual([]);
    expect([...seen].sort(), 'the light falls through all three bands').toEqual(BANDS.map((v) => Math.fround(v)).sort());

    expect(errorsOf(edgeR, 'operator_kind_rule').filter((i) => namesStep(i, EDGE_CALL)), `a ddx function called from a compute graph is operator_kind_rule naming the call ${EDGE_CALL}: ${shown(edgeR!['issues'])}`).not.toEqual([]);
    expect(errorsOf(cycleR, 'operator_cycle').filter((i) => said(i, 'a.f@1', 'a.g@1')), `a.f@1 → a.g@1 → a.f@1 is operator_cycle naming both: ${shown(cycleR!['issues'])}`).not.toEqual([]);
    expect(errorsOf(selfR, 'operator_cycle').filter((i) => said(i, 'a.h@1')), `a.h@1 calling itself is operator_cycle naming it: ${shown(selfR!['issues'])}`).not.toEqual([]);
    expect(errorsOf(fiveR, 'operator_limit').length, `use nested 5 deep is operator_limit: ${shown(fiveR!['issues'])}`).toBeGreaterThan(0);
    expect(fourR!['outcome'], `use nested 4 deep checks: ${shown(fourR!['issues'])}`).toBe('accepted');
    const failures = exactRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} the planted pack check function_declared_exact, which takes a function's declared exactness, lets the exact operator through and fails, naming the function`, () => {
    requireGpu();
    expect(clone(addPack())['functions'], `${ADD_FN} declares itself exact, which the check must not take`).toMatchObject({ [ADD_FN]: { exact: true } });
    const failures = exactRun('function_declared_exact');
    expect(failures.length, 'the planted check function_declared_exact fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${ADD_FN}:`)), `a failure names ${ADD_FN}:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
