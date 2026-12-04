import { describe, expect, it } from 'vitest';
import { plainWall } from './castle.ts';
import { glb, hull, overlapDepth, plantOverlap, type Hull } from './fixtures/planted/mesh.mjs';
import { fractureOf, names } from './fracture.ts';
import { AC, TIMEOUT, brief, hubOf, installPlanted, mentionsDepthMm, mustBeDone, ok, proof, runJob, statusOf, writeInput, type Hub } from './helpers.ts';

const PARAMS = { method: 'voronoi', sites: 300, seed: 11, noise: { amplitude: 0.02, frequency: 4 }, hulls: { max_points: 32 } };
const PLANTED = 'overlap-hulls@1.0.0';
const CHECK = 'fracture.hulls';

async function wall(hub: Hub) {
  const input = writeInput(hub, 'wall.glb', glb([plainWall()]));
  const run = await runJob(hub, 'fracture', PARAMS, [{ name: 'mesh', path: input.path }]);
  return { input, run };
}

describe(`${AC[7]} with noise 0.02 m no two bonded hulls of a 300-piece wall overlap by more than 1 mm, and a planted 3 mm overlap fails the job`, () => {
  it(`${AC[7]} the wall fractured at 300 Voronoi sites with noise amplitude 0.02 m has 300 cells, and every bonded pair of hulls overlaps by at most 1 mm`, async () => {
    const hub = await hubOf(['fracture']);
    const { run } = await wall(hub);
    const f = fractureOf(await mustBeDone(hub, run, 'the 300-site fracture of the wall', ['pieces', 'fracture', 'source']), 'the 300-site fracture');
    expect(new Set(f.pieces.map((p) => p.cell)).size, 'the pieces come from 300 cells').toBe(300);
    expect(f.bonds.length, 'the pieces are bonded').toBeGreaterThan(0);
    const hulls = new Map<string, Hull>(f.pieces.map((p) => [p.name, hull(p.hull)]));
    const deep = f.bonds.map((b) => ({ ...b, depth: overlapDepth(hulls.get(b.a)!, hulls.get(b.b)!, 0.001) })).filter((b) => b.depth > 0.001);
    proof('ac7-wall.json', { pieces: f.pieces.length, bonds: f.bonds.length, deep });
    expect(deep.map((b) => `${b.a} and ${b.b} overlap by ${(b.depth * 1000).toFixed(2)} mm`), 'bonded hulls that overlap by more than 1 mm').toEqual([]);
  }, TIMEOUT);

  it(`${AC[7]} the planted ${PLANTED}, whose first bond's hulls overlap by 3 mm, fails ${CHECK}, naming both pieces and the depth`, async () => {
    const hub = await hubOf(['fracture']);
    const { run } = await wall(hub);
    const right = fractureOf(await mustBeDone(hub, run, 'the right 300-site fracture', ['pieces', 'fracture', 'source']), 'the right fracture');
    const planted = plantOverlap(right.raw as never, 0.003);
    const pieces = new Map(planted.fracture.pieces.map((p) => [p.name, p.hull]));
    const depth = overlapDepth(hull(pieces.get(planted.a)!), hull(pieces.get(planted.b)!));
    expect(Math.abs(depth - 0.003), `this suite's judge reads the planted pair ${planted.a} and ${planted.b} as overlapping by 3 mm: ${depth * 1000} mm`).toBeLessThan(1e-4);
    ok(await installPlanted(hub, 'fracture', PLANTED, { mode: 'overlap', depth: 0.003 }), `the planted ${PLANTED} installed and listed for fracture`);
    const input = writeInput(hub, 'wall.glb', glb([plainWall()]));
    const bad = await runJob(hub, 'fracture', PARAMS, [{ name: 'mesh', path: input.path }], PLANTED);
    const reason = String(bad.outcome.value.reason ?? '');
    proof('ac7-planted.json', { reply: bad.outcome.value, a: planted.a, b: planted.b, depth });
    expect({ status: statusOf(bad.outcome), check: bad.outcome.value.check }, `the planted run: ${brief(bad)}`).toEqual({ status: 'failed', check: CHECK });
    expect(names(reason, planted.a) && names(reason, planted.b), `the reason names both pieces, ${planted.a} and ${planted.b}: ${reason}`).toBe(true);
    expect(mentionsDepthMm(reason, depth * 1000), `the reason names the depth, 3 mm (as mm or m): ${reason}`).toBe(true);
  }, TIMEOUT);
});
