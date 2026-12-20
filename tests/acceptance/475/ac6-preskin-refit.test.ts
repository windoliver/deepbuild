import { describe, expect, it } from 'vitest';
import { ITEM, blurLook, passCountDoc } from '../526/gpu/helpers.ts';
import { walker } from '../526/gpu/walker.ts';
import { AC, TIMEOUT, arr, expectLight, failsNaming, frameAt, framesOf, none, num, obj, requireMetal, runWithRays, str, useDir, useGpu, writeAsset, writeJson, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const VERTICES = 10_000;
const character = walker({ vertices: VERTICES });

interface Row { pass: string; item: string; vertices: number }
function countFailures(planted?: Planted): { failures: string[]; total: number } {
  const out = dir();
  const asset = writeAsset(out, character.glb);
  const doc = { ...passCountDoc(asset.sha), light_policy: { shadowed: { spots: 2 }, rays: 'auto' }, budget: { class: 'showpiece' } };
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', doc: writeJson(out, 'pass-count', doc), look: blurLook(null), size: [480, 360], fps: 20, assets: { [asset.sha]: asset.path },
    from: 7, frames: 1, capture: 'every', targets: ['final', 'ids'], counts: true, receipt: true,
  }], planted);
  expectLight(reply!, 'rays', 'the pre-skin fixture');
  const frame = frameAt(framesOf(reply!, 'the pre-skin fixture'), 7, 'the pre-skin fixture');
  const rows: Row[] = arr(obj(frame['counts'], 'frame 7: counts')['skinning'], 'frame 7: counts.skinning').map((r, i) => {
    const o = obj(r, `counts.skinning[${i}]`);
    return { pass: str(o['pass'], `counts.skinning[${i}].pass`), item: str(o['item'], `counts.skinning[${i}].item`), vertices: num(o['vertices'], `counts.skinning[${i}].vertices`) };
  }).filter((r) => r.item === ITEM);
  const total = rows.reduce((s, r) => s + r.vertices, 0);
  const failures = rows.filter((r) => r.pass !== 'preskin').map((r) => `the ${r.pass} pass puts ${r.vertices} vertices of ${ITEM} through the palette`);
  if (total !== VERTICES) failures.push(`${total} vertices of ${ITEM} go through the palette for one evaluated time, ${VERTICES} wanted, in the passes ${[...new Set(rows.map((r) => r.pass))].join(', ')}`);
  return { failures, total };
}

describe(`${AC[6]} the refit reads the pre-skinned buffer`, () => {
  it(`${AC[6]} with rays on, the pre-skin fixture puts its character's 10,000 vertices through the palette once for the evaluated time, all in the pre-skin`, () => {
    requireMetal();
    expect(character.vertices, 'the fixture has 10,000 vertices').toBe(VERTICES);
    none(countFailures().failures, 'the vertices through the palette');
  }, TIMEOUT);

  it(`${AC[6]} the planted refit that skins the mesh on its own puts 20,000 vertices through the palette for one time and fails on the count, naming the refit`, () => {
    requireMetal();
    const { failures, total } = countFailures('refit_skins_itself');
    expect(total, 'the planted refit skins the 10,000 vertices a second time').toBe(2 * VERTICES);
    failsNaming(failures, ['refit', '20000 vertices'], 'refit_skins_itself');
  }, TIMEOUT);
});
