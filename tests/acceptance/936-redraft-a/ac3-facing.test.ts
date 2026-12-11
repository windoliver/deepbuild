import { describe, expect, it } from 'vitest';
import { HEIGHT, character } from './fixtures.ts';
import { positionsOf, unpackGlb, type Glb } from './gltf.ts';
import {
  AC, TIMEOUT, assetOf, brief, finding, input, lodNode, meshNodesUnder, placedRange, positionBytes, rootOf, rotate, runGame, sha256, show, withWorld, type Recipe,
} from './helpers.ts';

const meshNodes = (g: Glb): number[] => (g.json.nodes as { mesh?: number }[]).flatMap((n, i) => (n.mesh !== undefined ? [i] : []));
const FACING_WEST: Recipe = { class: 'character', prompt: 'a sturdy courier in work clothes, T-pose', height: HEIGHT, budget: 'character', forward: '-x' };

describe(`${AC[3]} a character whose generated mesh faces −X is turned under a new root node, its vertices untouched, and passes; a recipe that rotates the vertices fails facing`, () => {
  it(`${AC[3]} the −X character passes with node 0 turning −X to +Z and holding no mesh, LOD 0's vertex bytes the lod0 input's own, and every further LOD a top-level node with the same root transform`, async () => {
    const c = character(HEIGHT / 7.5, -90);
    const given = unpackGlb(c.lod0!);
    await withWorld(async (w) => {
      const r = await runGame(w, FACING_WEST, [input(w, 'mesh', c.mesh), input(w, 'rigged', c.rigged!), input(w, 'lod0', c.lod0!)]);
      expect(r.status, brief(r)).toBe('done');
      const g = assetOf(w, r);
      const root = rootOf(g);
      const turned = rotate(root.rotation, [-1, 0, 0]);
      expect(turned.map((v, i) => Math.abs(v - [0, 0, 1][i]!) <= 1e-3), `node 0's rotation ${show(root.rotation)} turns −X to ${show(turned)}, not +Z`).toEqual([true, true, true]);
      expect(g.json.nodes[0]?.mesh, 'node 0 holds no mesh').toBeUndefined();
      const lod0 = meshNodesUnder(g, 0);
      expect(positionBytes(g, lod0).equals(positionBytes(given, meshNodes(given))), 'LOD 0\'s vertex bytes are the lod0 input\'s, byte for byte').toBe(true);
      const [low] = placedRange(g, lod0.flatMap((n) => positionsOf(g, g.json.meshes[g.json.nodes[n].mesh].primitives[0].attributes.POSITION)), 1);
      expect(Math.abs(low), 'the turned bind pose\'s lowest y').toBeLessThanOrEqual(0.01);
      for (const i of [1, 2, 3]) {
        const n = lodNode(g, i);
        expect(n, `a top-level node named *_LOD${i}: ${show(g.json.nodes.map((x: { name?: string }) => x.name))}`).toBeGreaterThan(0);
        const node = g.json.nodes[n];
        const same = [...(node.rotation ?? [0, 0, 0, 1]), ...(node.translation ?? [0, 0, 0])].map((v: number, k: number) => Math.abs(v - [...root.rotation, ...root.translation][k]!) <= 1e-6);
        expect(same.every(Boolean), `_LOD${i} carries node 0's transform: ${show(node)} vs ${show(root)}`).toBe(true);
      }
    });
  }, TIMEOUT);

  it(`${AC[3]} with the tool planted to rotate LOD vertices instead of adding a root node, the mesh's hash changes and the recipe fails facing, naming the asset and both hashes`, async () => {
    const c = character(HEIGHT / 7.5, -90);
    const given = unpackGlb(c.lod0!);
    const ownHashes = [sha256(c.lod0!), sha256(positionBytes(given, meshNodes(given)))];
    await withWorld(async (w) => {
      const r = await runGame(w, FACING_WEST, [input(w, 'mesh', c.mesh), input(w, 'rigged', c.rigged!), input(w, 'lod0', c.lod0!)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      const f = finding(r.reason, 'facing');
      expect(f, `the reason has a facing finding: ${r.reason}`).not.toBe('');
      expect(/asset/i.test(f), `it names the asset: ${f}`).toBe(true);
      const hashes = [...f.matchAll(/[0-9a-f]{64}/g)].map((m) => m[0]);
      expect(hashes.some((h) => ownHashes.includes(h)), `it names the lod0 input's hash (${ownHashes.join(' or ')}): ${f}`).toBe(true);
      expect(hashes.some((h) => !ownHashes.includes(h)), `it names the delivered LOD 0's other hash: ${f}`).toBe(true);
    }, 'game-rotates-vertices');
  }, TIMEOUT);
});
