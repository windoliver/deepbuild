import { beforeAll, describe, expect, it } from 'vitest';
import {
  MIRRORED, TANGENT_CHECK, TOOLS, angle, brief, cornerName, cornersOf, frameFaults, glbOf, keptNothing, mirroredQuads, namedCorners, openWorld, plant, proof, runJob, storedMesh, writeInput,
  type World,
} from './helpers.ts';

const PARAMS = { uv: 'uv0' };

describe('AC5 #1780.7cbe95ec Two 1 × 1 m quads side by side facing +z, the second mirrored in uv, read tangent (1, 0, 0) with w = +1 and (−1, 0, 0) with w = −1 within 1e-6 rad, and their shared edge\'s two vertices are split; w = +1 everywhere fails on the second quad, and averaging across the edge fails on the length', () => {
  let w: World;
  let path: string;
  beforeAll(async () => {
    w = await openWorld(['engine']);
    path = writeInput(w, 'mirrored', glbOf(mirroredQuads()));
  }, 600_000);

  it('AC5 #1780.7cbe95ec the first quad reads (1, 0, 0) with w = +1 and the mirrored one (−1, 0, 0) with w = −1 within 1e-6 rad, and the two shared-edge vertices are split', async () => {
    const input = mirroredQuads();
    const ran = await runJob(w, 'tangents', TOOLS.tangents, PARAMS, path);
    expect(ran.status, brief(ran)).toBe('done');
    const out = await storedMesh(w, ran);
    const corners = cornersOf(out, 'TEXCOORD_0');
    expect(corners.length).toBe(3 * input.faces.length);
    const wrong = corners.flatMap((c) => {
      const first = (MIRRORED.first as readonly number[]).includes(c.face);
      const want = first ? [1, 0, 0] : [-1, 0, 0];
      const off = angle(c.tangent, want);
      return off > 1e-6 || c.w !== (first ? 1 : -1) ? [`${cornerName(c)}: tangent (${c.tangent.join(', ')}) is ${off} rad off (${want.join(', ')}), w ${c.w}`] : [];
    });
    const split = MIRRORED.shared.map((v) => {
      const at = input.positions[v]!;
      const near = (p: number[]) => p.every((x, i) => x === at[i]);
      const of = (faces: readonly number[]) => new Set(corners.filter((c) => faces.includes(c.face) && near(c.position)).map((c) => c.vertex));
      const [a, b] = [of(MIRRORED.first), of(MIRRORED.second)];
      return { position: at, first: [...a], second: [...b], shared: [...a].filter((x) => b.has(x)) };
    });
    proof('ac5-mirrored.json', { outputs: ran.outputs, corners: corners.map((c) => ({ at: cornerName(c), t: c.tangent, w: c.w })), split });
    expect(wrong).toEqual([]);
    expect(frameFaults(corners)).toEqual([]);
    for (const s of split) {
      expect(s.first.length && s.second.length, `the shared-edge vertex at (${s.position.join(', ')}) is used by both quads in the output`).toBeTruthy();
      expect(s.shared, `output vertices at (${s.position.join(', ')}) used by both quads`).toEqual([]);
    }
  }, 600_000);

  it('AC5 #1780.7cbe95ec the planted w-plus tool fails geometry.tangents naming a corner of the mirrored quad, keeping nothing', async () => {
    const tool = await plant(w, 'tangents', 'w-plus');
    const ran = await runJob(w, 'tangents', tool, PARAMS, path);
    proof('ac5-planted-w-plus.json', { reply: ran.outcome.value });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(TANGENT_CHECK);
    const named = namedCorners(ran.reason);
    expect(named.length, `the reason names no corner: ${ran.reason}`).toBeGreaterThan(0);
    expect(named.filter((n) => n.mesh !== 0 || n.prim !== 0 || !(MIRRORED.second as readonly number[]).includes(n.face)), 'named corners off the mirrored quad').toEqual([]);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);

  it('AC5 #1780.7cbe95ec the planted averages-seam tool fails geometry.tangents on the tangent\'s length, naming a corner on the shared edge, keeping nothing', async () => {
    const input = mirroredQuads();
    const tool = await plant(w, 'tangents', 'averages-seam');
    const ran = await runJob(w, 'tangents', tool, PARAMS, path);
    proof('ac5-planted-averages-seam.json', { reply: ran.outcome.value });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(TANGENT_CHECK);
    expect(ran.reason).toContain('length');
    const named = namedCorners(ran.reason);
    expect(named.length, `the reason names no corner: ${ran.reason}`).toBeGreaterThan(0);
    const offEdge = named.filter((n) => n.mesh !== 0 || n.prim !== 0 || !(MIRRORED.shared as readonly number[]).includes(input.faces[n.face]?.[n.corner] ?? -1));
    expect(offEdge, 'named corners that aren\'t on the shared edge').toEqual([]);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);
});
