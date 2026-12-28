import { describe, expect, it } from 'vitest';
import { AC, CHEST_ATTRIBUTES, bitForBit, chestTangents, compressed, keptNamesOf, missingAttributes, withFirstUv1OneUlpUp, withinStep, writeInput, type Chest } from './helpers.ts';

let chest: Promise<Chest> | undefined;
const chestOf = (): Promise<Chest> => (chest ??= chestTangents('5195-ac1'));

describe('compress keeps the vertex attributes of the chest\'s tangents mesh', () => {
  it(`${AC[1]} compress with quantize false keeps NORMAL, TANGENT, TEXCOORD_0 and TEXCOORD_1 bit for bit on every output vertex`, async () => {
    const c = await chestOf();
    expect(keptNamesOf(c.glb)).toEqual(CHEST_ATTRIBUTES);
    expect(bitForBit(c.glb, await compressed(c, { quantize: false }))).toEqual([]);
  });

  it(`${AC[1]} compress with quantize true keeps NORMAL, TANGENT, TEXCOORD_0 and TEXCOORD_1 within the quantization step on every output vertex`, async () => {
    const c = await chestOf();
    expect(keptNamesOf(c.glb)).toEqual(CHEST_ATTRIBUTES);
    expect(withinStep(c.glb, await compressed(c, { quantize: true }))).toEqual([]);
  });

  it(`${AC[1]} planted twin: a compressed chest one ulp off in one uv1 value keeps every attribute and the bit-for-bit measure names TEXCOORD_1 alone`, async () => {
    const c = await chestOf();
    const nudged = writeInput(c.w, 'chest-tangents-uv1-one-ulp-up.glb', withFirstUv1OneUlpUp(c.bytes));
    const out = await compressed(c, { quantize: false }, { name: 'mesh', path: nudged.path });
    expect(missingAttributes(c.glb, out)).toEqual([]);
    const named = bitForBit(c.glb, out).map((f) => /^(NORMAL|TANGENT|TEXCOORD_\d+):/.exec(f)?.[1]).filter((n) => n !== undefined);
    expect(named).toEqual(['TEXCOORD_1']);
  });
});
