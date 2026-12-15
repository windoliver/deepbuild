import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXT_MESHOPT, KHR_MESHOPT, dracoGlb, meshoptKtx2Glb, requiring } from './formats.ts';
import { AC, TIMEOUT, convert, notRefusedForRequirement, openWorld, probed, readsTheLaneOnly, refusedFor, storedPath, type License, type World } from './helpers.ts';

const LICENSE: License = { name: 'CC-BY-4.0', allows: ['export', 'post'] };
const OUTSIDE_TOOL = 'outside-convert@1.0.0';
const UNREAD = [EXT_MESHOPT, KHR_MESHOPT, 'VENDOR_acceptance_unread_1984'];
const READ = ['KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_unlit', 'KHR_materials_emissive_strength', 'KHR_materials_sheen'];
const delivered = { 'part-draco.glb': dracoGlb(true), 'part-meshopt-ktx2.glb': meshoptKtx2Glb() };

let world: Promise<World> | undefined;
const rig = (): Promise<World> => (world ??= openWorld(Object.entries(delivered).map(([name, bytes]) => ({ name, bytes, license: LICENSE }))));

describe(`${AC[2]} compressed .glb files convert into a working copy while the delivered file stays as it came, and a file requiring an extension the canvas doesn't read is refused at probe`, () => {
  it(`${AC[2]} a .glb requiring ${UNREAD.join(', ')} is refused at probe with extension_required naming it, while one requiring an extension the import reads, or only using an unread one, isn't`, async () => {
    const files = [
      ...UNREAD.map((e) => ({ name: `requires-${e}`, glb: requiring([e]) })),
      { name: 'requires-read-ones', glb: requiring(READ) },
      { name: 'uses-meshopt', glb: requiring([], [EXT_MESHOPT]) },
    ];
    const replies = await probed(files);
    UNREAD.forEach((e, i) => refusedFor(replies[i]!, e, `the .glb that requires ${e}`));
    notRefusedForRequirement(replies[UNREAD.length]!, `the .glb that requires only ${READ.join(', ')}`);
    notRefusedForRequirement(replies[UNREAD.length + 1]!, `the .glb that lists ${EXT_MESHOPT} only in extensionsUsed`);
  }, TIMEOUT);

  it(`${AC[2]} a Draco .glb converts into a working copy the validator passes with positions within its quantization step, and the delivered file stays as it came`, async () => {
    const w = await rig();
    const r = await convert(w, OUTSIDE_TOOL, { from: 'gltf', to: 'glb' }, [{ name: 'file', file: 'part-draco.glb' }]);
    expect(readFileSync(storedPath(w, w.sha['part-draco.glb']!)).equals(delivered['part-draco.glb']), 'the delivered Draco file stays as it came').toBe(true);
    readsTheLaneOnly(r, 'the Draco .glb converts into a working copy');
  }, TIMEOUT);

  it(`${AC[2]} a meshopt .glb with KTX2 images converts into a working copy the validator passes with positions within its quantization step, and the delivered file stays as it came`, async () => {
    const w = await rig();
    const r = await convert(w, OUTSIDE_TOOL, { from: 'gltf', to: 'glb' }, [{ name: 'file', file: 'part-meshopt-ktx2.glb' }]);
    expect(readFileSync(storedPath(w, w.sha['part-meshopt-ktx2.glb']!)).equals(delivered['part-meshopt-ktx2.glb']), 'the delivered meshopt file stays as it came').toBe(true);
    readsTheLaneOnly(r, 'the meshopt .glb with KTX2 images converts into a working copy');
  }, TIMEOUT);
});
