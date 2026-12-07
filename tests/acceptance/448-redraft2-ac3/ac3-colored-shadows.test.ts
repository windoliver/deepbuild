import { describe, it } from 'vitest';
import {
  AC, COLORED, type GpuPlanted, type JsonObject, type Pinhole, type Rgba, type V3, box, channelsWithin, coloredStage, encodePngRgba, failsNaming, fmt, frameAt,
  framesOf, glassPane, hashOf, linearOf, look, luxAt, material, none, only, requireMetal, runGpu, set, useDir, useGpu, view3dCall, writeJson, writeNamed,
} from '../448/helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();
const A: V3 = [0.8, 0.4, 0.6];
const B: V3 = [0.6, 0.8, 0.4];
const A_NEW: V3 = [0.3, 0.9, 0.5];
const UNDER_A: V3 = [-0.25, 0, 0];
const UNDER_BOTH: V3 = [0.25, 0, 0];
const UNDER_BLOCK: V3 = [-0.25, 0, -0.3];
const CARD_TOP: V3 = [-0.25, 1.71, 0.25];
const LEAF_AT: V3 = [0, 1, -1.2];
const LUX = COLORED.sunLux;
const LINEAR_SCALE = 1;
const MID_GREY_LOOK = look('none', Math.log2((2 * LUX) / (1.2 * Math.PI)));

const lux = (img: Rgba, cam: Pinhole, p: V3): V3 => luxAt(img, cam, p, 1, LINEAR_SCALE);

type Order = 'a_first' | 'b_first';
interface StageOpts { order?: Order; paneA?: JsonObject; withB?: boolean }
function panes(opts: StageOpts): Record<string, JsonObject> {
  const a = { mat_a: opts.paneA ?? glassPane(A), pane_a: box([1, 0.01, 1], [0, 1, 0], { material: 'mat_a' }) };
  const b = opts.withB === false ? {} : { mat_b: glassPane(B), pane_b: box([1, 0.01, 1], [0.5, 1.2, 0], { material: 'mat_b' }) };
  return opts.order === 'b_first' ? { ...b, ...a } : { ...a, ...b };
}
function stage(id: string, view: 'low' | 'high', leaf: string, opts: StageOpts = {}): JsonObject {
  return coloredStage(id, view, {
    ...panes(opts),
    card: box([0.2, 0.02, 0.2], [CARD_TOP[0], 1.7, CARD_TOP[2]], { material: 'white' }),
    block: box([0.2, 0.1, 0.2], [UNDER_BLOCK[0], 0.5, UNDER_BLOCK[2]], { material: 'white' }),
    leaf_mat: material({ base_color: [0.2, 0.8, 0.2, 1], roughness: 0.8, alpha_mode: 'mask', alpha_cutoff: 0.5, maps: { base_color: leaf }, shadow: 'colored' }),
    leaf: box([0.6, 0.01, 0.6], LEAF_AT, { material: 'leaf_mat' }),
  });
}
const leafPng = (): Buffer => encodePngRgba(64, 64, (x) => (x < 32 ? [60, 200, 60, 255] : [60, 200, 60, 0]));

function coloredFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const leaf = writeNamed(out, leafPng(), 'png');
  const assets = { [leaf.sha]: leaf.path };
  const at = (name: string, doc: JsonObject, extra: JsonObject = {}): JsonObject =>
    view3dCall({ doc: writeJson(out, name, doc), look: MID_GREY_LOOK, size: COLORED.size, targets: ['linear'], assets, ...extra });
  const recolor = [{ frame: 1, writer: 'agent:sess-alpha', ops: [set('mat_a', 'params/base_color', [...A_NEW, 1])] }];
  const replies = runGpu(bin(), out, [
    at('a-first', stage('colored-a-first', 'low', leaf.sha)),
    at('b-first', stage('colored-b-first', 'low', leaf.sha, { order: 'b_first' })),
    at('blend', stage('colored-blend', 'low', leaf.sha, { withB: false, paneA: glassPane(A, { alpha_mode: 'blend', base_color: [...A, 0.5], transmission: 0 }) })),
    at('card', stage('colored-card', 'high', leaf.sha)),
    at('recolored', stage('colored-recolored', 'low', leaf.sha), { frames: 2, capture: [1], patches: recolor }),
  ], planted);
  const [clean] = runGpu(bin(), out, [at('clean', stage('colored-clean', 'low', leaf.sha, { paneA: glassPane(A_NEW) }))], planted);
  const img = replies.slice(0, 4).map((r, i) => linearOf(out, only(r, `colored call ${i}`), COLORED.size, `colored call ${i}`));
  const failures: string[] = [];
  for (const [k, order] of [[0, 'pane_a drawn first'], [1, 'pane_b drawn first']] as const) {
    failures.push(...channelsWithin(lux(img[k]!, COLORED.low, UNDER_A), A.map((v) => v * LUX), 0.01, `pane_a (${order}): the floor under it`));
    failures.push(...channelsWithin(lux(img[k]!, COLORED.low, UNDER_BOTH), A.map((v, c) => v * B[c]! * LUX), 0.01, `pane_a and pane_b (${order}): the floor under both`));
    const shade = lux(img[k]!, COLORED.low, UNDER_BLOCK);
    if (shade.some((v) => v > 0.01 * LUX)) failures.push(`block (${order}): the floor in its shadow under the panes takes ${fmt(shade)} lx, direct sun`);
  }
  failures.push(...channelsWithin(lux(img[2]!, COLORED.low, UNDER_A), [9_000, 7_000, 8_000], 0.01, 'pane_a at alpha_mode blend, alpha 0.5, transmission 0: the floor under it'));
  failures.push(...channelsWithin(lux(img[3]!, COLORED.high, CARD_TOP), [LUX, LUX, LUX], 0.01, 'card: its sunlit top above the panes'));
  let dark = 0; let lit = 0;
  for (const dx of [-0.25, -0.15, 0.15, 0.25]) for (const dz of [-0.25, -0.15, 0.15, 0.25]) {
    const p: V3 = [LEAF_AT[0] + dx, 0, LEAF_AT[2] + dz];
    const e = lux(img[0]!, COLORED.low, p);
    if (e.every((v) => v < 0.01 * LUX)) dark++;
    else if (e.every((v) => Math.abs(v - LUX) <= 0.01 * LUX)) lit++;
    else failures.push(`leaf: the floor at (${p[0].toFixed(2)}, ${p[2].toFixed(2)}) under the mask leaf reads ${fmt(e)} lx, neither its solid texels' black nor the untinted ${LUX} lx of its cut texels`);
  }
  if (dark < 4 || lit < 4) failures.push(`leaf: of 16 floor points under the mask leaf ${dark} are dark and ${lit} untinted lit, not its cutoff shape's half and half`);
  const recolored = frameAt(framesOf(replies[4]!, 'the recolored pane'), 1, 'the recolored pane');
  const fresh = only(clean!, 'the clean render of the recolored pane');
  if (hashOf(recolored, 'recolored') !== hashOf(fresh, 'clean')) failures.push(`pane_a: after its base color changed, the cached frame ${recolored.pixel_hash} differs from a clean render ${fresh.pixel_hash}`);
  failures.push(...channelsWithin(lux(linearOf(out, recolored, COLORED.size, 'recolored'), COLORED.low, UNDER_A), A_NEW.map((v) => v * LUX), 0.01, 'pane_a: after its base color changed, the floor under it'));
  return failures;
}

describe(`${ID} see-through parts with shadow: colored tint the light they let through`, () => {
  it(`${ID} two panes tint the floor by their product in either order, a blended pane by (1 − a) + a × base, the card above stays white, the box and the mask leaf cast black, and a recolor equals a clean render`, () => {
    requireMetal();
    none(coloredFailures(), 'colored shadows');
  }, 3_600_000);

  it(`${ID} colored parts in the map's depth, no colored depth, and a map key without the panes' colors each fail, naming the pane or the card`, () => {
    requireMetal();
    failsNaming(coloredFailures('colored_into_depth'), ['pane_a'], '--planted colored_into_depth');
    failsNaming(coloredFailures('colored_no_depth'), ['card'], '--planted colored_no_depth');
    failsNaming(coloredFailures('colored_key_omits_color'), ['pane_a: after its base color changed'], '--planted colored_key_omits_color');
  }, 3_600_000);
});
