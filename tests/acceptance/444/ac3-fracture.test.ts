import { describe, expect, it } from 'vitest';
import { CASTLE_VOLUME, FRACTURE_PARAMS, castleWall } from './castle.ts';
import { glb, volume, watertightFailures } from './fixtures/planted/mesh.mjs';
import { fractureOf, bondKey } from './fracture.ts';
import { AC, TIMEOUT, brief, hubOf, mustBeDone, outputsOf, proof, receiptOf, runJob, writeInput } from './helpers.ts';

const OUTPUTS = ['pieces', 'fracture', 'source'];

describe(`${AC[3]} a fracture of a wall gives pieces, hulls, a bond graph and its source mesh by hash, the same for the same seed and inputs`, () => {
  it(`${AC[3]} the castle wall at 24 Voronoi sites, seed 7, gives watertight pieces that fill the wall, a hull each, bonds between its own pieces that join them all, and its source by hash; a second hub gives the same bytes`, async () => {
    const hub = await hubOf(['fracture']);
    const bytes = glb([castleWall()]);
    const wall = writeInput(hub, 'wall.glb', bytes);
    const run = await runJob(hub, 'fracture', FRACTURE_PARAMS, [{ name: 'mesh', path: wall.path }]);
    const d = await mustBeDone(hub, run, 'the fracture of the castle wall', OUTPUTS);
    const f = fractureOf(d, 'the fracture of the castle wall');
    proof('ac3-fracture.json', { reply: run.outcome.value, fracture: f.raw });
    expect(f.source, 'the fracture names its source mesh by the input\'s SHA-256').toBe(wall.sha);
    expect(d.outputs.source, 'the output source is the input mesh, byte for byte').toBe(wall.sha);
    expect(f.pieces.length, 'the wall breaks into more than one piece').toBeGreaterThan(1);
    const names = new Set(f.pieces.map((p) => p.name));
    expect(names.size, 'each piece has its own name').toBe(f.pieces.length);
    let total = 0;
    for (const p of f.pieces) {
      expect(watertightFailures(p.mesh, `piece ${p.name}`), `piece ${p.name} is closed`).toEqual([]);
      expect(p.hull.length >= 4 && p.hull.length <= 32 && p.hull.every((q) => q.length === 3 && q.every(Number.isFinite)), `piece ${p.name}'s hull holds 4 to max_points 32 points: ${p.hull.length}`).toBe(true);
      total += volume(p.mesh);
    }
    expect(Math.abs(total - CASTLE_VOLUME), `the pieces fill the wall's ${CASTLE_VOLUME} m³; together they enclose ${total}`).toBeLessThan(1e-3);
    const keys = f.bonds.map((b) => bondKey(b.a, b.b));
    expect(f.bonds.every((b) => names.has(b.a) && names.has(b.b) && b.a !== b.b), 'every bond joins two different pieces of this fracture').toBe(true);
    expect(new Set(keys).size, 'no bond is listed twice').toBe(keys.length);
    const reached = new Set([f.pieces[0]!.name]);
    for (let grew = true; grew;) { grew = false; for (const b of f.bonds) if (reached.has(b.a) !== reached.has(b.b)) { reached.add(b.a); reached.add(b.b); grew = true; } }
    expect(reached.size, 'the bond graph joins every piece of the one wall').toBe(f.pieces.length);

    const other = await hubOf(['fracture'], 'second');
    const again = await runJob(other, 'fracture', FRACTURE_PARAMS, [{ name: 'mesh', path: writeInput(other, 'wall.glb', bytes).path }]);
    await mustBeDone(other, again, 'the same fracture on a second hub', OUTPUTS);
    expect({ cache: receiptOf(again.outcome).cache, outputs: outputsOf(again.outcome) }, `the same seed and inputs on a hub with no cache compute the same bytes: ${brief(again)}`).toEqual({ cache: 'miss', outputs: d.outputs });
  }, TIMEOUT);
});
