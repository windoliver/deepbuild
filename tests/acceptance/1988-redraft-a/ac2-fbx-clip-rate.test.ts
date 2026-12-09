import { describe, expect, it } from 'vitest';
import { CLIP, CLIP_FRAMES, PLANTED_FPS, SOURCE_FPS, skinnedFbx } from './fixtures.ts';
import { keyTimes, readGlb, resampledAt } from './glb.ts';
import { AC2, FBX, TIMEOUT, convertIn, convertTools, heldOrBlocked, installPlanted, openWorld, plantedConvert, show, shown, storedGlbs } from './helpers.ts';

const SOURCE = 'character.fbx';
const PLANTED = 'fbx-at-24fps@1.0.0';
const SECONDS = CLIP_FRAMES / SOURCE_FPS;

describe(`${AC2} a skinned FBX's clip keeps its source's frame rate`, () => {
  it(`${AC2} a planted convert that bakes the clip at 24 fps from a 30 fps source fails, naming the clip`, async () => {
    const w = await openWorld([{ name: SOURCE, bytes: Buffer.from(skinnedFbx()) }]);
    heldOrBlocked(w, FBX.tool);
    const planted = plantedConvert({ tool: PLANTED, from: 'fbx', forwardTo: FBX.path, source: (file) => file, mesh: (glb) => resampledAt(glb, PLANTED_FPS) });
    const installed = await installPlanted(w, planted);
    expect(installed.code, `deep install of the planted ${PLANTED}, which reads from: fbx, joins convert: ${shown(installed)}`).toBe(0);
    expect(await convertTools(w), `deep_job lists ${PLANTED} as a tool of convert`).toContain(PLANTED);
    const before = storedGlbs(w);
    const ran = await convertIn(w, PLANTED, { from: 'fbx', to: 'glb' }, SOURCE);
    expect(planted.wrote.length, `the planted convert ran on ${SOURCE} and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    const g = readGlb(planted.wrote[0]!);
    const clip = (g.json.animations ?? []).find((a: { name?: string }) => a.name === CLIP);
    expect(clip, `the planted .glb holds the clip ${CLIP}: ${show(g.json.animations?.map((a: { name?: string }) => a.name))}`).toBeDefined();
    const spine = (g.json.nodes as { name?: string }[]).findIndex((n) => n.name === 'Spine');
    const times = keyTimes(g, clip, spine, 'rotation');
    expect(times.length, `the planted clip is keyed at ${PLANTED_FPS} fps over ${SECONDS} s: ${show(times)}`).toBe(SECONDS * PLANTED_FPS + 1);
    for (const [i, t] of times.entries()) expect(Math.abs(t - i / PLANTED_FPS), `key ${i} of the planted clip is at ${i}/${PLANTED_FPS} s: ${t}`).toBeLessThanOrEqual(1e-6);
    expect(ran.value.status, `the convert on the planted ${PLANTED} fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(String(ran.value.reason ?? ''), `the failure names the clip ${CLIP}`).toContain(CLIP);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
