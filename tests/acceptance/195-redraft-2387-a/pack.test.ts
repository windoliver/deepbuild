import { beforeAll, expect, it } from 'vitest';
import { ID, NAMES, PLANT, SIZE, cellProblems, loadAssetTools, packJob, packedOf, pixelSpec, runAtlasPack, sha256, type Packed, type Registered } from './helpers.ts';

let reg: Registered;
let first: Packed;

beforeAll(async () => {
  reg = await loadAssetTools();
  first = packedOf(await runAtlasPack(reg, packJob()));
}, 120_000);

it(`${ID} packs 40 sprites of 16 px into one 512 px RGBA8 atlas, each in its cell by name order with a 1 px ring extruding its edge`, async () => {
  expect(first.atlas.subarray(12, 16).toString('latin1')).toBe('IHDR');
  expect([first.atlas.readUInt32BE(16), first.atlas.readUInt32BE(20), first.atlas[24], first.atlas[25]]).toEqual([SIZE, SIZE, 8, 6]);
  const byCodePoint = [...NAMES].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  expect(first.numbers).toEqual(Object.fromEntries(byCodePoint.map((n, k) => [n, k])));
  expect(NAMES.flatMap((name, k) => cellProblems(first.image, k, first.numbers[name]!)).slice(0, 5)).toEqual([]);
  const verdict = await reg.checks.get('atlas.pack.padding')!(pixelSpec(packJob(), first));
  expect([verdict.outcome, verdict.failures]).toEqual(['passed', []]);
});

it(`${ID} the index atlas.pack writes records atlas, the SHA-256 of the atlas image it was packed with`, () => {
  expect(first.fields['atlas']).toBe(sha256(first.atlas));
});

it(`${ID} packing the same sprites again, given in another order, writes the same atlas and index bytes`, async () => {
  const reversed = NAMES.map((_, k) => NAMES.length - 1 - k);
  const again = packedOf(await runAtlasPack(reg, packJob(reversed), { TZ: 'Pacific/Chatham', LC_ALL: 'fr_FR.UTF-8', LANG: 'fr_FR.UTF-8' }));
  expect({ atlas: sha256(again.atlas), index: sha256(again.index) }).toEqual({ atlas: sha256(first.atlas), index: sha256(first.index) });
});

it(`${ID} a planted packer that leaves the padding empty fails atlas.pack.padding, naming the first tile`, async () => {
  const planted = packedOf(await runAtlasPack(reg, packJob(), { DEEP_195_PLANT: PLANT }));
  const verdict = await reg.checks.get('atlas.pack.padding')!(pixelSpec(packJob(), planted));
  expect(verdict.outcome).toBe('failed');
  const firstTile = Object.entries(planted.numbers).find(([, n]) => n === 0)![0];
  expect(firstTile).toBe('altar');
  const message = String(verdict.failures[0]?.message ?? '');
  expect(message).toContain('atlas.pack.padding');
  expect(message).toContain(JSON.stringify(firstTile));
  for (const other of NAMES.filter((n) => n !== firstTile)) expect(message).not.toContain(JSON.stringify(other));
});
