import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { baseColorPngOf, firstPixelOf, srgbToLinear, uvSphere } from './glb.ts';
import { TIMEOUT, brief, convert, installConvertTool, openWorld, sha256, shown, startPlant, storedPath, validatorErrors } from './helpers.ts';
import { bakesLinearValuesIntoTheSrgbBaseColorMap } from './plant.ts';

const AC1 = 'AC1 #1989.ef22b55a';
const TOOL = 'planted-linear-baker@1.0.0';
const MATERIAL = 'M_rust';
const LICENSE = { name: 'CC-BY-4.0', allows: ['export', 'post'] as ('export' | 'post')[] };
const MTLX = Buffer.from([
  '<?xml version="1.0"?>',
  '<materialx version="1.38">',
  '  <standard_surface name="SR_rust" type="surfaceshader">',
  '    <input name="base_color" type="color3" value="0.8, 0.2, 0.1" />',
  '    <input name="metalness" type="float" value="1" />',
  '    <input name="specular_roughness" type="float" value="0.3" />',
  '    <input name="subsurface" type="float" value="0.5" />',
  '  </standard_surface>',
  `  <surfacematerial name="${MATERIAL}" type="material">`,
  '    <input name="surfaceshader" type="surfaceshader" nodename="SR_rust" />',
  '  </surfacematerial>',
  '</materialx>',
  '',
].join('\n'));

describe(`${AC1} MaterialX convert: the base color map is sRGB`, () => {
  it(`${AC1} a planted baker that writes the linear values into the sRGB base color map reads red back as 0.604 and fails, naming the map, keeping no mesh`, async () => {
    const sphere = uvSphere();
    const w = await openWorld([{ name: 'rust.mtlx', bytes: MTLX, license: LICENSE }, { name: 'sphere.glb', bytes: sphere, license: LICENSE }]);
    const plant = await startPlant(bakesLinearValuesIntoTheSrgbBaseColorMap);
    const installed = await installConvertTool(w, plant, TOOL, { type: 'object', properties: { from: { enum: ['mtlx'] } }, required: ['from'] });
    expect(installed.code, `the planted baker, whose params take only from: mtlx, qualifies on convert's mtlx fixture and joins convert at deep install: ${shown(installed)}`).toBe(0);

    const r = await convert(w, TOOL, { from: 'mtlx', to: 'glb', material: MATERIAL, onto: w.sha['sphere.glb'], size: 64 }, [{ name: 'file', file: 'rust.mtlx' }, { name: 'onto', file: 'sphere.glb' }]);
    const baked = plant.calls.find((c) => c.params.material === MATERIAL && c.params.onto === w.sha['sphere.glb'])?.mesh;
    if (!baked) return expect.fail(`the job reached the planted baker with the material and the sphere: ${brief(r)}`);
    expect(await validatorErrors(baked), 'the planted bake passes the Khronos validator, so its only fault is the map\'s encoding').toEqual([]);
    expect(srgbToLinear(firstPixelOf(baseColorPngOf(baked))[0]!), 'the planted base color map\'s red, read as sRGB').toBeCloseTo(0.604, 3);

    expect(r.status, `the convert fails: ${brief(r)}`).toBe('failed');
    expect(r.text, `the failure names the base color map: ${brief(r)}`).toMatch(/base color|base_color|baseColor/);
    expect(r.value.outputs?.mesh, `the failed convert answers no mesh: ${brief(r)}`).toBeUndefined();
    expect(existsSync(storedPath(w, sha256(baked))), 'the evidence store keeps no copy of the planted bake').toBe(false);
  }, TIMEOUT);
});
