import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HUMANOID_FRAMES, HUMANOID_FRAME_TIME, humanoidBvh } from './fixtures.ts';
import { nodeAt, readGlb, worldPosition } from './glb.ts';
import { TIMEOUT, brief, convert, convertTools, installConvertTool, openWorld, sha256, shown, startPlant, storedPath } from './helpers.ts';
import { bvhRotationsInXyzOrder } from './plant.ts';

const AC1 = 'AC1 #1988.e6b479f7';
const TOOL = 'planted-bvh-xyz-order@1.0.0';
const FILE = 'humanoid.bvh';

describe(`${AC1} BVH convert: each joint's rotation composed in the channel order the file lists`, () => {
  it(`${AC1} a planted convert that multiplies the hips' rotations in X, Y, Z order (Rx · Ry · Rz) instead of the listed Z, X, Y order (Rz · Rx · Ry) points the spine along −X and fails, naming the joint and the frame`, async () => {
    const w = await openWorld([{ name: FILE, bytes: humanoidBvh() }]);
    const plant = await startPlant(bvhRotationsInXyzOrder);
    const installed = await installConvertTool(w, plant, 'test/planted-bvh-xyz-order', TOOL, 'bvh');
    expect(installed.code, `the planted convert, whose params take only from: bvh, qualifies on convert's BVH fixture and joins convert at deep install: ${shown(installed)}`).toBe(0);
    expect(await convertTools(w), 'deep_job list names the planted tool among convert\'s tools').toContain(TOOL);

    const r = await convert(w, TOOL, { from: 'bvh', to: 'glb' }, FILE);
    const call = plant.calls.find((c) => c.file === w.sha[FILE]);
    if (!call?.mesh) return expect.fail(`the job reached the planted convert with ${FILE} and it answered a .glb: ${call?.failed ?? 'no call'}; ${brief(r)}`);
    const glb = readGlb(call.mesh);
    for (let f = 0; f < HUMANOID_FRAMES; f++) {
      const t = f * HUMANOID_FRAME_TIME;
      const hips = worldPosition(glb, nodeAt(glb, 'Hips'), t);
      const spine = worldPosition(glb, nodeAt(glb, 'Spine'), t);
      const along = spine.map((v, k) => v - hips[k]!);
      const length = Math.hypot(...along);
      const direction = along.map((v) => v / length);
      expect(direction.map((v, k) => Math.abs(v - [-1, 0, 0][k]!)).every((d) => d <= 1e-6), `the planted .glb's spine points along −X at frame ${f}: (${direction.join(', ')})`).toBe(true);
    }

    expect(r.status, `the convert fails: ${brief(r)}`).toBe('failed');
    expect(r.text, `the failure names the joint: ${brief(r)}`).toMatch(/\b(Hips|Spine)\b/);
    expect(r.text, `the failure names the frame: ${brief(r)}`).toMatch(/\bframe\s*\d+/i);
    expect(r.value.outputs?.mesh, `the failed convert answers no mesh: ${brief(r)}`).toBeUndefined();
    expect(existsSync(storedPath(w, sha256(call.mesh))), 'the evidence store keeps no copy of the planted .glb').toBe(false);
  }, TIMEOUT);
});
