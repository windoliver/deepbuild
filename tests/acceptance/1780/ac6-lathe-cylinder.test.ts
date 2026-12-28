import { beforeAll, describe, expect, it } from 'vitest';
import {
  LATHE, TANGENT_CHECK, TOOLS, angle, brief, cornerName, cornersOf, dot, frameFaults, glbOf, keptNothing, lathe, namedCorners, namesNear, openWorld, plant, proof, runJob, storedMesh, unit, writeInput,
  type World,
} from './helpers.ts';

const PARAMS = { uv: 'uv0' };
const LEAN = Math.sin(Math.PI / LATHE.segments);

describe('AC6 #1780.f8a32bac On a 32-segment lathe cylinder of radius 0.5 m with smooth normals and its natural uv0, every side corner\'s tangent lies along the circle the way u grows within 1e-6 rad with t · n under 1e-6; a face tangent not made orthogonal fails naming the corner', () => {
  let w: World;
  let path: string;
  beforeAll(async () => {
    w = await openWorld(['engine']);
    path = writeInput(w, 'lathe', glbOf(lathe()));
  }, 600_000);

  it('AC6 #1780.f8a32bac every side corner\'s tangent lies along the circle through its vertex, the way u grows, within 1e-6 rad, with t · n under 1e-6', async () => {
    const ran = await runJob(w, 'tangents', TOOLS.tangents, PARAMS, path);
    expect(ran.status, brief(ran)).toBe('done');
    const out = await storedMesh(w, ran);
    const corners = cornersOf(out, 'TEXCOORD_0');
    expect(corners.length).toBe(3 * 2 * LATHE.segments);
    const off = corners.flatMap((c) => {
      const [x, , z] = c.position as [number, number, number];
      const along = unit([z, 0, -x]);
      const a = angle(c.tangent, along);
      const tn = Math.abs(dot(c.tangent, unit(c.normal)));
      return a > 1e-6 || tn > 1e-6 ? [`${cornerName(c)}: ${a} rad off the circle's way, t · n ${tn}`] : [];
    });
    proof('ac6-lathe.json', { outputs: ran.outputs, worst: Math.max(...corners.map((c) => angle(c.tangent, unit([c.position[2]!, 0, -c.position[0]!])))) });
    expect(off).toEqual([]);
    expect(frameFaults(corners)).toEqual([]);
  }, 600_000);

  it('AC6 #1780.f8a32bac the planted face-tangent tool leaves t · n at 0.098 and fails geometry.tangents naming the corner, keeping nothing', async () => {
    const tool = await plant(w, 'tangents', 'face-tangent');
    const ran = await runJob(w, 'tangents', tool, PARAMS, path);
    proof('ac6-planted-face-tangent.json', { reply: ran.outcome.value, lean: LEAN });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(TANGENT_CHECK);
    const named = namedCorners(ran.reason);
    expect(named.length, `the reason names no corner: ${ran.reason}`).toBeGreaterThan(0);
    expect(named.filter((n) => n.mesh !== 0 || n.prim !== 0 || n.face >= 2 * LATHE.segments || n.corner > 2), 'named corners the cylinder lacks').toEqual([]);
    expect(namesNear(ran.reason, LEAN, 5e-4), `the reason names no t · n near ${LEAN}: ${ran.reason}`).toBe(true);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);
});
