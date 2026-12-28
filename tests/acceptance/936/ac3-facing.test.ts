import { describe, expect, it } from 'vitest';
import { TALL, character, positionBytesOf, readGlb, rotate, subtree } from './gltf.ts';
import { AC, CHARACTER_INPUTS, CHARACTER_OVERRIDE, TIMEOUT, brief, fileOf, findingOf, passed, proof, runGame, show, stored, withWorld, type Recipe } from './helpers.ts';

const FACING_MINUS_X: Recipe = { class: 'character', prompt: 'a scout facing −X', height: TALL, budget: 'character', forward: '-x', override: CHARACTER_OVERRIDE };

describe(`${AC[3]} a character whose generated mesh faces −X is turned under a new root node, never by rotating its vertices, and a recipe that rotates the vertices fails naming the asset`, () => {
  it(`${AC[3]} the delivered node 0 turns −X to +Z, LOD 0 and the skeleton hang under it, LOD 0's vertex bytes are the lod0 input's byte for byte, and the set passes`, async () => {
    await withWorld(async (w) => {
      const f = fileOf(w, 'rigged', character({ facing: '-x' }));
      const g = await runGame(w, FACING_MINUS_X, CHARACTER_INPUTS(f));
      proof('ac3-facing.json', g.value);
      passed(g);
      const asset = readGlb(stored(w, g.outputs.asset ?? ''));
      const root = asset.json.nodes[0];
      const turned = rotate((root.rotation ?? [0, 0, 0, 1]) as number[], [-1, 0, 0]);
      expect(turned.map((x) => Math.round(x * 1000) / 1000 + 0), `node 0's rotation ${show(root.rotation)} turns −X to +Z`).toEqual([0, 0, 1]);
      const under = subtree(asset, 0);
      const meshNodes = under.filter((n) => asset.json.nodes[n].mesh !== undefined);
      expect(meshNodes.length, 'LOD 0 hangs under node 0').toBeGreaterThan(0);
      const lod0 = readGlb(f.bytes);
      expect(meshNodes.some((n) => positionBytesOf(asset, asset.json.nodes[n].mesh).equals(positionBytesOf(lod0, 0))), 'a mesh under node 0 holds the lod0 input\'s POSITION bytes, byte for byte').toBe(true);
      const joints = ((asset.json.skins?.[0]?.joints ?? []) as number[]);
      expect(joints.length, 'the asset keeps the skeleton').toBe(17);
      expect(joints.filter((j) => !under.includes(j)), 'joints outside node 0\'s subtree').toEqual([]);
    });
  }, TIMEOUT);

  it(`${AC[3]} the planted game-rotates-vertices recipe changes LOD 0's hash and fails facing, naming the asset, the lod0 input's hash and the delivered one`, async () => {
    await withWorld(async (w) => {
      const f = fileOf(w, 'rigged', character({ facing: '-x' }));
      const g = await runGame(w, FACING_MINUS_X, CHARACTER_INPUTS(f));
      proof('ac3-rotates-vertices.json', g.value);
      const finding = findingOf(g, 'facing');
      expect(finding, `the finding names the asset: ${brief(g)}`).toMatch(/\basset\b/);
      expect(finding, 'the finding names the lod0 input\'s hash').toContain(f.sha256);
      expect((finding.match(/\b[0-9a-f]{64}\b/g) ?? []).filter((h) => h !== f.sha256).length, `the finding names LOD 0's own, other hash: ${finding}`).toBeGreaterThan(0);
    }, 'game-rotates-vertices');
  }, TIMEOUT);
});
