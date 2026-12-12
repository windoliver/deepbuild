import { describe, expect, it } from 'vitest';
import {
  AC, ORM_PARAMS, SIZE, brief, byHash, chunkTypes, decodeLevel0, decodePng, dfdOf, done, failure, keptNothing, lumaPsnr, plant, proof, runJob,
  stored, unwrapAndBake, validateGltf, withWorld, type EnginePlant, type Line,
} from './helpers.ts';

const COLOR = { base_color: { transfer: 'srgb', primaries: 'bt709' }, emission: { transfer: 'srgb', primaries: 'bt709' }, normal: { transfer: 'linear', primaries: 'unspecified' }, orm: { transfer: 'linear', primaries: 'unspecified' } };
const ENCODE = { base_color: 'uastc', emission: 'uastc', normal: 'uastc', orm: 'uastc' };

describe(`${AC[3]} The chest's KTX2 files declare sRGB with BT.709 for color and linear with unspecified primaries for data, pass ktx validate --gltf-basisu, and the normal map decodes within the encoder's error`, () => {
  it(`${AC[3]} each of the chest's four .ktx2 files declares its map's transfer function and primaries in its data format descriptor and passes ktx validate --gltf-basisu, and the normal map's level 0 is within the receipt's PSNR of the baked PNG`, async () => {
    await withWorld(async (w) => {
      const chest = await unwrapAndBake(w);
      const pack = await done(w, 'pack', ORM_PARAMS, [byHash('roughness', chest.bake.outputs.roughness!), byHash('metallic', chest.bake.outputs.metallic!)]);
      const encode = await done(w, 'texture.encode', ENCODE, [
        byHash('base_color', chest.bake.outputs.base_color!), byHash('emission', chest.bake.outputs.emission!),
        byHash('normal', chest.bake.outputs.normal!), byHash('orm', pack.outputs.orm!),
      ]);
      const receipt = JSON.parse((await stored(w, encode, 'receipt')).toString('utf8')) as Line;
      const read: Line = {};
      const validator: Line = {};
      for (const map of Object.keys(COLOR) as (keyof typeof COLOR)[]) {
        const file = await stored(w, encode, map);
        const dfd = dfdOf(file);
        const ran = await validateGltf(file);
        read[map] = { sha256: encode.outputs[map], ...dfd };
        validator[map] = { code: ran.code, out: ran.out };
        expect({ map, transfer: dfd.transfer, primaries: dfd.primaries }).toEqual({ map, ...COLOR[map] });
        expect([dfd.width, dfd.height]).toEqual([SIZE, SIZE]);
        expect(ran.code, `ktx validate --gltf-basisu on ${map}: ${ran.out.slice(0, 1500)}`).toBe(0);
      }
      const normalPng = await stored(w, chest.bake, 'normal');
      expect(chunkTypes(normalPng).filter((t) => ['sRGB', 'gAMA', 'iCCP', 'cHRM', 'cICP'].includes(t)), 'colour tags in the baked normal PNG').toEqual([]);
      const decoded = await decodeLevel0(await stored(w, encode, 'normal'));
      const psnr = lumaPsnr(decodePng(normalPng), decoded);
      const claimed = Number(receipt.maps?.normal?.psnr);
      proof('ac3-ktx2.json', { bake: chest.bake.outputs, pack: pack.outputs, encode: encode.outputs, receipt, read, validator, normal: { psnr, claimed } });
      expect(Number.isFinite(claimed), `the receipt's normal psnr: ${JSON.stringify(receipt.maps?.normal)}`).toBe(true);
      expect(psnr, `the normal map's level 0 against the baked PNG, the receipt claims ${claimed} dB`).toBeGreaterThanOrEqual(claimed - 0.01);
    });
  }, 3_600_000);

  it(`${AC[3]} the planted normal-srgb encoder and the planted tool-defaults encode each fail the job naming the normal map, and keep nothing`, async () => {
    await withWorld(async (w) => {
      const chest = await unwrapAndBake(w, ['normal']);
      const replies: Line = {};
      for (const name of ['normal-srgb', 'tool-defaults'] as EnginePlant[]) {
        const ran = await runJob(w, 'texture.encode', await plant(w, 'texture.encode', name), { normal: 'uastc' }, [byHash('normal', chest.bake.outputs.normal!)]);
        replies[name] = ran.outcome.value;
        const { check, reason } = failure(ran);
        expect(check, brief(ran)).toMatch(/^texture\.encode\./);
        expect(reason, brief(ran)).toContain('normal');
        expect(await keptNothing(w, ran)).toEqual([]);
      }
      proof('ac3-plants.json', replies);
    });
  }, 3_600_000);
});
