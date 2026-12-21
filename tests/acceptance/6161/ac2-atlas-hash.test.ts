import { expect, test } from 'vitest';
import { atlasHashChanges } from './helpers.ts';

test("AC2 #6161.165f8556 the tile-map tool's fragment names the same atlas asset at stagger-odd.tmx, tall-iso.tmx and flame.tmx when another deflate writes its PNG with the same pixels", async () => {
  expect(await atlasHashChanges('tilemap-import', ['stagger-odd.tmx', 'tall-iso.tmx', 'flame.tmx'])).toEqual([]);
}, 300_000);

test("AC2 #6161.165f8556 the sprite tool's fragment names the same atlas asset at the fixture sheet when another deflate writes its PNG with the same pixels", async () => {
  expect(await atlasHashChanges('sprites-import', ['sheet'])).toEqual([]);
}, 300_000);
