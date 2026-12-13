import { describe, expect, it } from 'vitest';
import { colladaCubeCentimetresZUp, ldrawBox, ldrawLibrary, lwoBox, mdd, quadGlb, threeMfCube, vtkPolydataBox, type Vec3 } from './fixtures.ts';
import { AC3, TIMEOUT, convertIn, convertTools, openWorld, sha256, show } from './helpers.ts';

const LIBRARY = ldrawLibrary();
const CLOTH: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
const ONTO = quadGlb(CLOTH);

describe(`${AC3} with no convert tool installed, a convert is BLOCKED with one unblock ask`, () => {
  it(`${AC3} with no runner plug-in installed, a convert of each new format is BLOCKED with an unblock ask, and running it again asks the same one ask`, async () => {
    const w = await openWorld([
      { name: 'cube.dae', bytes: colladaCubeCentimetresZUp() },
      { name: 'cube.3mf', bytes: threeMfCube() },
      { name: 'box.ldr', bytes: ldrawBox() },
      { name: 'ldraw-library.zip', bytes: LIBRARY },
      { name: 'box.lwo', bytes: lwoBox('LWO2', { min: [0, 0, 0], max: [1, 1, 1] }) },
      { name: 'cloth.mdd', bytes: mdd([0], [CLOTH]) },
      { name: 'cloth.glb', bytes: ONTO },
      { name: 'box.vtk', bytes: vtkPolydataBox({ min: [0, 0, 0], max: [1, 1, 1] }) },
    ], { runner: false });
    expect(await convertTools(w), 'no convert tool is installed').toEqual([]);
    const runs: [string, Record<string, unknown>, string, Record<string, string[]>][] = [
      ['dae-convert@1.0.0', { from: 'dae', to: 'glb' }, 'cube.dae', {}],
      ['3mf-convert@1.0.0', { from: '3mf', to: 'glb' }, 'cube.3mf', {}],
      ['ldraw-convert@1.0.0', { from: 'ldr', to: 'glb', parts: sha256(LIBRARY) }, 'box.ldr', { library: ['ldraw-library.zip'] }],
      ['lwo-convert@1.1.0', { from: 'lwo', to: 'glb' }, 'box.lwo', {}],
      ['mdd-convert@1.0.0', { from: 'mdd', to: 'glb', onto: w.sources['cloth.glb'] }, 'cloth.mdd', { onto: ['cloth.glb'] }],
      ['vtk-convert@1.0.0', { from: 'vtk', to: 'glb' }, 'box.vtk', {}],
    ];
    for (const [tool, params, file, more] of runs) {
      const first = await convertIn(w, tool, params, file, more);
      expect(first.value.status, `the convert of ${file} on ${tool} with no tool installed is BLOCKED: ${first.text.slice(0, 1500)}`).toBe('BLOCKED');
      expect(typeof first.value.ask === 'string' && first.value.ask.length > 0, `the BLOCKED convert of ${file} carries an unblock ask: ${show(first.value)}`).toBe(true);
      const again = await convertIn(w, tool, params, file, more);
      expect(again.value.ask, `the convert of ${file} run again asks the same one ask`).toBe(first.value.ask);
    }
  }, TIMEOUT);
});
