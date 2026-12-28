import { describe, expect, it } from 'vitest';
import { HONEST, PLANTED } from './convert.ts';
import { lwoFacing } from './figures.ts';
import { TIMEOUT, convertIn, fixture, installed, openWorld, stored, storedGlbs, testTool } from './helpers.ts';

const SOURCE = fixture('convert/cube.lwo');
const PARAMS = { from: 'lwo', to: 'glb' };
const INPUTS = [{ name: 'file', file: 'cube.lwo' }];

describe('#5130.89e0eb72 convert.glb holds an LWO convert to its source polygons\' facing', () => {
  it('#5130.89e0eb72 the LWO cube converts to a .glb whose every triangle faces its source polygon\'s way once z is negated, and a planted convert that keeps the file\'s clockwise winding fails, naming the layer and a polygon', async () => {
    const w = await openWorld([{ name: 'cube.lwo', bytes: SOURCE }]);
    const honest = testTool('lwo-test-convert@1.0.0', 'lwo', HONEST.lwo);
    const planted = testTool('lwo-keeps-clockwise@1.0.0', 'lwo', HONEST.lwo, PLANTED.lwo);
    await installed(w, 'lwo-5130', honest, planted);

    const done = await convertIn(w, honest.tool, PARAMS, INPUTS);
    expect(done.value.status, `the honest convert of cube.lwo is done: ${done.text.slice(0, 1500)}`).toBe('done');
    const kept = stored(w, done.value.outputs?.mesh?.sha256);
    if (!kept) return expect.fail(`the evidence store holds the honest convert's mesh: ${done.text.slice(0, 1500)}`);
    const good = lwoFacing(SOURCE, kept);
    expect(good.triangles, 'the cube\'s 6 quads make 12 triangles').toBe(12);
    expect(good.findings, 'every triangle faces its source polygon\'s way once z is negated').toEqual([]);

    const before = storedGlbs(w);
    const ran = await convertIn(w, planted.tool, PARAMS, INPUTS);
    expect(planted.wrote.length, `the planted convert ran on cube.lwo and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    expect(lwoFacing(SOURCE, planted.wrote[0]!).findings.length, 'the planted .glb has triangles facing against their polygons').toBeGreaterThan(0);
    expect(ran.value.status, `the convert on the planted ${planted.tool} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.value.check, 'the check that fails it is convert.glb').toBe('convert.glb');
    const reason = String(ran.value.reason ?? '');
    expect(reason, 'the failure names the layer, by its number or its name cube').toMatch(/\blayer\s*#?\s*\d+|\bcube\b/i);
    expect(reason, 'the failure names a polygon by its number').toMatch(/\bpolygons?\s*#?\s*\d+/i);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
