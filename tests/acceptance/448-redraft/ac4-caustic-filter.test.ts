import { describe, it } from 'vitest';
import {
  AC, COLORED, type GpuPlanted, type JsonObject, type V3, box, coloredStage, failsNaming, fmt, glassPane, isObject, linearOf, none, only, refusalOf,
  requireMetal, runGpu, shown, useDir, useGpu, view3dCall, writeJson,
} from '../448/helpers.ts';
import { sceneLuxAt } from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();
const LUX = COLORED.sunLux;

const step = (op: string, args: JsonObject): JsonObject => ({ op, args });
function checkerOp(): JsonObject {
  return {
    kind: 'gpu.material@1', name: 'Caustic checker',
    params: {
      origin: 'composed', about: 'The #448 fixture: a checker of 1 and 0.25 in 0.1 m squares of the pane\'s own x and z, which are the world\'s at the origin.', inputs: {}, cost: { ns_per_px: 50 },
      steps: {
        p: step('position@1', { space: 'world' }), px: step('split@1', { x: 'p', pick: 'x' }), pz: step('split@1', { x: 'p', pick: 'z' }),
        cx: step('clamp@1', { x: 'px', lo: -1000, hi: 1000 }), cz: step('clamp@1', { x: 'pz', lo: -1000, hi: 1000 }),
        sx: step('mul@1', { a: 'cx', b: 10 }), sz: step('mul@1', { a: 'cz', b: 10 }), fx: step('floor@1', { x: 'sx' }), fz: step('floor@1', { x: 'sz' }),
        cells: step('add@1', { a: 'fx', b: 'fz' }), half: step('mul@1', { a: 'cells', b: 0.5 }), odd: step('fract@1', { x: 'half' }), is_odd: step('gt@1', { a: 'odd', b: 0.25 }),
        level: step('select@1', { f: 1, t: 0.25, cond: 'is_odd' }), filter: step('compose@1', { x: 'level', y: 'level', z: 'level' }),
      },
      outputs: { shadow_filter: 'filter' },
    },
  };
}
function constOp(value: number): JsonObject {
  return {
    kind: 'gpu.material@1', name: `Filter of ${value}`,
    params: { origin: 'composed', about: `The #448 fixture: shadow_filter ${value} everywhere.`, inputs: {}, cost: { ns_per_px: 50 }, steps: { c: step('const@1', { value: [value, value, value], type: 'vec3' }) }, outputs: { shadow_filter: 'c' } },
  };
}
const causticStage = (id: string, op: JsonObject, shadow: 'colored' | 'cast' = 'colored'): JsonObject => coloredStage(id, 'low', {
  caustic: op,
  [shadow === 'cast' ? 'glass_cast' : 'glass']: glassPane([1, 1, 1], { shadow, op: 'caustic' }),
  pane: box([0.8, 0.01, 0.8], [0, 1, 0], { material: shadow === 'cast' ? 'glass_cast' : 'glass' }),
});
const centres = [-0.25, -0.15, -0.05, 0.05, 0.15, 0.25];
const checker = (x: number, z: number): number => ((Math.floor(x * 10 + 1e-9) + Math.floor(z * 10 + 1e-9)) % 2 === 0 ? 1 : 0.25);

function causticFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const replies = runGpu(bin(), out, [
    view3dCall({ doc: writeJson(out, 'checker', causticStage('caustic-checker', checkerOp())), size: COLORED.size, targets: ['linear'] }),
    view3dCall({ doc: writeJson(out, 'twice', causticStage('caustic-twice', constOp(2))), size: COLORED.size, targets: ['linear'] }),
  ], planted);
  const [checkerImg, twiceImg] = replies.map((r, i) => linearOf(out, only(r, `caustic call ${i}`), COLORED.size, `caustic call ${i}`));
  const failures: string[] = [];
  for (const x of centres) for (const z of centres) {
    const p: V3 = [x, 0, z];
    const want = LUX * checker(x, z);
    const e = sceneLuxAt(checkerImg!, COLORED.low, p, 1);
    if (e.some((v) => Math.abs(v - want) > 0.01 * want)) failures.push(`the checker: the floor at the square centred (${x.toFixed(2)}, ${z.toFixed(2)}) reads ${fmt(e)} lx, not ${want} within 1%`);
    const t = sceneLuxAt(twiceImg!, COLORED.low, p, 1);
    if (t.some((v) => Math.abs(v - LUX) > 0.01 * LUX)) failures.push(`a filter of 2: the floor at (${x.toFixed(2)}, ${z.toFixed(2)}) reads ${fmt(t)} lx, not the light's own ${LUX} within 1%`);
  }
  return failures;
}

describe(`${ID} a shadow_filter shapes the light a colored part lets through, read from the scene-referred linear target`, () => {
  it(`${ID} a checker filter throws 10,000 and 2,500 lx at its squares' centres, a filter of 2 gives 10,000 lx, and the operator on a shadow: cast part is refused with operator_kind_rule naming the output and the material`, () => {
    requireMetal();
    none(causticFailures(), 'the caustic checker');
    const out = dir();
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'cast', causticStage('caustic-cast', checkerOp(), 'cast')), size: COLORED.size, targets: ['linear'] })]);
    const r = refusalOf(reply!, 'the checker operator on a shadow: cast part');
    const text = shown(r);
    none([
      ...(r['code'] === 'refused' ? [] : [`the refusal's code is ${String(r['code'])}, not the check issues' envelope refused: ${text}`]),
      ...(Array.isArray(r['issues']) && r['issues'].some((i) => isObject(i) && i['code'] === 'operator_kind_rule') ? [] : [`the refusal holds no issue of code operator_kind_rule: ${text}`]),
      ...(text.includes('shadow_filter') ? [] : [`the refusal doesn't name the output shadow_filter: ${text}`]),
      ...(text.includes('glass_cast') ? [] : [`the refusal doesn't name the material glass_cast: ${text}`]),
    ], 'the operator on a shadow: cast part');
  }, 3_600_000);

  it(`${ID} a filter applied in the color pass and an unclamped filter each fail, naming the point`, () => {
    requireMetal();
    failsNaming(causticFailures('shadow_filter_in_color_pass'), [/the checker: the floor at the square centred \(-?\d\.\d\d, -?\d\.\d\d\)/], '--planted shadow_filter_in_color_pass');
    failsNaming(causticFailures('shadow_filter_unclamped'), [/a filter of 2: the floor at \(-?\d\.\d\d, -?\d\.\d\d\) reads/], '--planted shadow_filter_unclamped');
  }, 3_600_000);
});
