import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHARACTER, skinnedCharacterFbx } from './fixtures.ts';
import { clipTimes, readGlb } from './glb.ts';
import { TIMEOUT, brief, convert, convertTools, installConvertTool, openWorld, sha256, shown, startPlant, storedPath } from './helpers.ts';
import { fbxBakedAt24 } from './plant.ts';

const AC2 = 'AC2 #1988.d5a8beb9';
const TOOL = 'planted-fbx-24-fps@1.0.0';
const FILE = 'character.fbx';

describe(`${AC2} FBX convert: a skinned character keeps its clip at the source's frame rate`, () => {
  it(`${AC2} a planted convert that bakes the clip at 24 fps from a 30 fps source fails, naming the clip`, async () => {
    const w = await openWorld([{ name: FILE, bytes: skinnedCharacterFbx() }]);
    const plant = await startPlant(fbxBakedAt24);
    const installed = await installConvertTool(w, plant, 'test/planted-fbx-24-fps', TOOL, 'fbx');
    expect(installed.code, `the planted convert, whose params take only from: fbx, qualifies on convert's FBX fixture and joins convert at deep install: ${shown(installed)}`).toBe(0);
    expect(await convertTools(w), 'deep_job list names the planted tool among convert\'s tools').toContain(TOOL);

    const r = await convert(w, TOOL, { from: 'fbx', to: 'glb' }, FILE);
    const call = plant.calls.find((c) => c.file === w.sha[FILE]);
    if (!call?.mesh) return expect.fail(`the job reached the planted convert with ${FILE} and it answered a .glb: ${call?.failed ?? 'no call'}; ${brief(r)}`);
    const glb = readGlb(call.mesh);
    expect(glb.json.skins?.[0]?.joints?.length, 'the planted .glb keeps the source\'s joint count').toBe(CHARACTER.joints.length);
    expect(glb.json.meshes?.[0]?.primitives?.[0]?.targets?.length, 'the planted .glb keeps the source\'s one blend shape').toBe(1);
    const times = clipTimes(glb, CHARACTER.clip);
    expect(times.length, `the planted .glb holds the clip ${CHARACTER.clip}`).toBeGreaterThan(0);
    for (const keys of times) {
      expect(keys.every((t, k) => Math.abs(t - k / 24) <= 1e-6), `the planted clip is keyed at 24 frames a second: ${keys.slice(0, 4).join(', ')}`).toBe(true);
      expect(Math.abs(keys.at(-1)! - CHARACTER.seconds), 'the planted clip lasts the source\'s duration within one frame').toBeLessThanOrEqual(1 / CHARACTER.fps);
    }

    expect(r.status, `the convert fails: ${brief(r)}`).toBe('failed');
    expect(r.text, `the failure names the clip ${CHARACTER.clip}: ${brief(r)}`).toContain(CHARACTER.clip);
    expect(r.value.outputs?.mesh, `the failed convert answers no mesh: ${brief(r)}`).toBeUndefined();
    expect(existsSync(storedPath(w, sha256(call.mesh))), 'the evidence store keeps no copy of the planted .glb').toBe(false);
  }, TIMEOUT);
});
