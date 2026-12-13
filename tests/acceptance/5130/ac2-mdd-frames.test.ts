import { describe, expect, it } from 'vitest';
import { HONEST, PLANTED } from './convert.ts';
import { mddFrames } from './figures.ts';
import { TIMEOUT, convertIn, fixture, installed, openWorld, stored, storedGlbs, testTool } from './helpers.ts';

const SOURCE = fixture('convert/block.mdd');
const ONTO = fixture('block.glb');
const INPUTS = [{ name: 'file', file: 'block.mdd' }, { name: 'onto', file: 'block.glb' }];

describe('#5130.f6f0276a convert.glb holds an MDD convert to its frames', () => {
  it('#5130.f6f0276a the MDD fixture onto block.glb converts to a clip whose weights move every vertex to its frame\'s point within 1e-5 at each frame\'s time, and a planted convert that plays the frames in reverse fails, naming the frame', async () => {
    const w = await openWorld([{ name: 'block.mdd', bytes: SOURCE }, { name: 'block.glb', bytes: ONTO }]);
    const params = { from: 'mdd', to: 'glb', onto: w.sources['block.glb'] };
    const honest = testTool('mdd-test-convert@1.0.0', 'mdd', HONEST.mdd);
    const planted = testTool('mdd-frames-reversed@1.0.0', 'mdd', HONEST.mdd, PLANTED.mdd);
    await installed(w, 'mdd-5130', honest, planted);

    const done = await convertIn(w, honest.tool, params, INPUTS);
    expect(done.value.status, `the honest convert of block.mdd onto block.glb is done: ${done.text.slice(0, 1500)}`).toBe('done');
    const kept = stored(w, done.value.outputs?.mesh?.sha256);
    if (!kept) return expect.fail(`the evidence store holds the honest convert's mesh: ${done.text.slice(0, 1500)}`);
    const good = mddFrames(SOURCE, kept);
    expect(good.frames, 'the fixture holds 4 frames').toBe(4);
    expect(good.findings, 'at each frame\'s time the clip mdd\'s weights move every vertex to that frame\'s point, z negated, within 1e-5').toEqual([]);

    const before = storedGlbs(w);
    const ran = await convertIn(w, planted.tool, params, INPUTS);
    expect(planted.wrote.length, `the planted convert ran on block.mdd and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    expect(mddFrames(SOURCE, planted.wrote[0]!).findings.length, 'the planted clip puts vertices off their frame\'s points').toBeGreaterThan(0);
    expect(ran.value.status, `the convert on the planted ${planted.tool} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.value.check, 'the check that fails it is convert.glb').toBe('convert.glb');
    expect(String(ran.value.reason ?? ''), 'the failure names a frame by its number').toMatch(/\bframes?\s*#?\s*\d+/i);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
