import { describe, expect, it } from 'vitest';
import { HONEST, PLANTED } from './convert.ts';
import { vtkFacing } from './figures.ts';
import { TIMEOUT, convertIn, fixture, installed, openWorld, stored, storedGlbs, testTool } from './helpers.ts';

const SOURCE = fixture('convert/sheet.vtk');
const PARAMS = { from: 'vtk', to: 'glb' };
const INPUTS = [{ name: 'file', file: 'sheet.vtk' }];

describe('#5130.474b97bb convert.glb holds a VTK convert to its cells\' facing', () => {
  it('#5130.474b97bb the VTK sheet fixture (polygons and a triangle strip) converts to triangles that each face their cell\'s way, and a planted convert that fans a strip without alternating fails, naming the cell', async () => {
    const w = await openWorld([{ name: 'sheet.vtk', bytes: SOURCE }]);
    const honest = testTool('vtk-test-convert@1.0.0', 'vtk', HONEST.vtk);
    const planted = testTool('vtk-strip-unalternated@1.0.0', 'vtk', HONEST.vtk, PLANTED.vtk);
    await installed(w, 'vtk-5130', honest, planted);

    const done = await convertIn(w, honest.tool, PARAMS, INPUTS);
    expect(done.value.status, `the honest convert of sheet.vtk is done: ${done.text.slice(0, 1500)}`).toBe('done');
    const kept = stored(w, done.value.outputs?.mesh?.sha256);
    if (!kept) return expect.fail(`the evidence store holds the honest convert's mesh: ${done.text.slice(0, 1500)}`);
    const good = vtkFacing(SOURCE, kept);
    expect(good.triangles, 'the 2 quads and the 6-point strip make 8 triangles').toBe(8);
    expect(good.findings, 'every triangle faces its cell\'s way').toEqual([]);

    const before = storedGlbs(w);
    const ran = await convertIn(w, planted.tool, PARAMS, INPUTS);
    expect(planted.wrote.length, `the planted convert ran on sheet.vtk and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    expect(vtkFacing(SOURCE, planted.wrote[0]!).findings.length, 'the planted .glb has strip triangles facing against their cell').toBeGreaterThan(0);
    expect(ran.value.status, `the convert on the planted ${planted.tool} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.value.check, 'the check that fails it is convert.glb').toBe('convert.glb');
    expect(String(ran.value.reason ?? ''), 'the failure names the cell by its number').toMatch(/\b(?:cell|strip)\s*#?\s*\d+/i);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
