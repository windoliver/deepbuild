import { describe, expect, it } from 'vitest';
import { BVH_FRAMES, hipsListedInXyzOrder, humanoidBvh } from './fixtures.ts';
import { boneDirectionPerKey, type Vec3 } from './glb.ts';
import { AC1, BVH, TIMEOUT, convertIn, convertTools, heldOrBlocked, installPlanted, openWorld, plantedConvert, show, shown, storedGlbs } from './helpers.ts';

const SOURCE = 'humanoid.bvh';
const PLANTED = 'bvh-hips-xyz@1.0.0';
const MINUS_X: Vec3 = [-1, 0, 0];
const within = (got: Vec3, want: Vec3, tolerance: number): boolean => got.every((v, k) => Math.abs(v - want[k]!) <= tolerance);

describe(`${AC1} a BVH's hips rotation is composed in the channel order the file lists`, () => {
  it(`${AC1} a planted convert that multiplies the hips' rotations as Rx · Ry · Rz instead of the listed Rz · Rx · Ry points the spine along −X and fails, naming the joint and the frame`, async () => {
    const w = await openWorld([{ name: SOURCE, bytes: Buffer.from(humanoidBvh()) }]);
    heldOrBlocked(w, BVH.tool);
    const planted = plantedConvert({ tool: PLANTED, from: 'bvh', forwardTo: BVH.path, source: (file) => Buffer.from(hipsListedInXyzOrder(file.toString('utf8'))), mesh: (glb) => glb });
    const installed = await installPlanted(w, planted);
    expect(installed.code, `deep install of the planted ${PLANTED}, which reads from: bvh, joins convert: ${shown(installed)}`).toBe(0);
    expect(await convertTools(w), `deep_job lists ${PLANTED} as a tool of convert`).toContain(PLANTED);
    const before = storedGlbs(w);
    const ran = await convertIn(w, PLANTED, { from: 'bvh', to: 'glb' }, SOURCE);
    expect(planted.wrote.length, `the planted convert ran on ${SOURCE} and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    const spine = boneDirectionPerKey(planted.wrote[0]!, 'Hips', 'Spine');
    expect(spine.length, `the planted .glb keys the hips in each of the ${BVH_FRAMES} frames: ${show(spine)}`).toBe(BVH_FRAMES);
    for (const [frame, { direction }] of spine.entries()) expect(within(direction, MINUS_X, 1e-6), `in frame ${frame} the planted .glb's spine points along −X: ${show(direction)}`).toBe(true);
    expect(ran.value.status, `the convert on the planted ${PLANTED} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    const reason = String(ran.value.reason ?? '');
    expect(reason, 'the failure names the joint Hips').toContain('Hips');
    expect(reason, 'the failure names a frame by its number').toMatch(/\bframes?\s*#?\s*\d+/i);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
