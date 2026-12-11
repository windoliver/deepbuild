import { describe, expect, it } from 'vitest';
import { none, requireMetal, useDir, useGpu } from '../../423/helpers.ts';
import { bumpGlb, splatGlb } from './fixtures.ts';
import { AC, TIMEOUT, droppedOf, probeOne, putFile, refusalFailures, shown, viewOf, warningsOf } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const NEAR = { position: [0, 0.5, 3] as [number, number, number], target: [0.3, 0.3, 0] as [number, number, number], fov: 40 };

describe(`${AC[15]} bump and splat extensions are listed or refused, never silently ignored`, () => {
  it(`${AC[15]} a material using EXT_materials_bump imports with the extension in its dropped entry and a warning on the item`, () => {
    const bytes = bumpGlb();
    const entry = probeOne(gpu(), dir(), bytes, 'the bumped wall');
    expect(entry['code'], `the bumped wall is admitted: ${shown(entry)}`).toBeUndefined();
    expect(droppedOf(entry, 'the bumped wall'), 'material 0 lists EXT_materials_bump in dropped').toEqual([{ material: 0, input: 'EXT_materials_bump' }]);
    requireMetal();
    const warnings = warningsOf(viewOf(gpu(), dir(), 'doc-435-bump', 'wall', putFile(dir(), bytes), NEAR), 'the bumped wall view');
    expect(warnings.filter((w) => w.what === 'EXT_materials_bump').map((w) => ({ item: w.item, material: w.material })), `one warning on the item wall names EXT_materials_bump: ${JSON.stringify(warnings)}`).toEqual([{ item: 'wall', material: 0 }]);
  }, TIMEOUT);

  it(`${AC[15]} a .glb whose mesh uses KHR_gaussian_splatting is refused at mesh import, naming the extension and the splat kind, never drawn as points`, () => {
    const bytes = splatGlb();
    none(refusalFailures(probeOne(gpu(), dir(), bytes, 'the splat scan'), 'splat_kind', '/meshes/0/primitives/0', ['KHR_gaussian_splatting', 'splat@1'], 'the splat scan'), 'the probe refuses the splat mesh, pointing to the splat kind');
    requireMetal();
    const reply = viewOf(gpu(), dir(), 'doc-435-splat', 'scan', putFile(dir(), bytes), NEAR);
    expect(reply['code'], `a view3d item naming the splat scan is refused splat_kind, never drawn as points: ${shown(reply)}`).toBe('splat_kind');
  }, TIMEOUT);
});
