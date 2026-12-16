import { beforeAll, describe, expect, it } from 'vitest';
import {
  NO_UV_AREA, TANGENT_CHECK, TOOLS, angle, brief, cornerName, cornersOf, frameFaults, glbOf, keptNothing, namedCorners, namesNumber, openWorld, plant, proof, reversedAndTurned, runJob, storedMesh,
  storedReceipt, turnedFrom, twoHundred, uvArea, writeInput, type Corner, type JobRun, type V2, type World,
} from './helpers.ts';

const PARAMS = { uv: 'uv0' };
const FACES = 200;

function differences(first: Corner[], second: Corner[]): string[] {
  const at = new Map(first.map((c) => [`${c.face}/${c.corner}`, c]));
  const found: string[] = [];
  for (const c of second) {
    const from = turnedFrom(FACES, c.face, c.corner);
    const was = at.get(`${from.face}/${from.corner}`);
    if (!was) { found.push(`${cornerName(c)} has no corner in the first run`); continue; }
    const off = angle(c.tangent, was.tangent);
    if (off > 1e-6 || c.w !== was.w) found.push(`${cornerName(c)}: ${off} rad and w ${c.w} against the first run's face ${from.face} corner ${from.corner} (w ${was.w})`);
  }
  return found;
}

describe('AC7 #1780.b6869dcd A 200-face mesh with 3 faces of no UV area finishes with exactly those 3 listed; a tool that lists none fails naming the faces; reversed and turned, each corner agrees within 1e-6 rad and its sign exactly; a tool taking each group\'s tangent from its first face fails naming the corner', () => {
  let w: World;
  let paths: { first: string; turned: string };
  beforeAll(async () => {
    w = await openWorld(['engine']);
    paths = { first: writeInput(w, 'two-hundred', glbOf(twoHundred())), turned: writeInput(w, 'two-hundred-turned', glbOf(reversedAndTurned(twoHundred()))) };
  }, 600_000);

  it('AC7 #1780.b6869dcd the mesh finishes with exactly its 3 faces of no UV area listed, and reversed and turned it gives each corner the same tangent within 1e-6 rad and the same sign', async () => {
    const m = twoHundred();
    const areas = m.faces.map((f) => uvArea(f.map((v) => m.uv0![v]!) as V2[]));
    const total = areas.reduce((s, a) => s + Math.abs(a), 0);
    expect(m.faces.length).toBe(FACES);
    expect(areas.map((a, f) => (Math.abs(a) < 1e-12 * total ? f : -1)).filter((f) => f >= 0), 'the fixture\'s faces of no UV area, measured here').toEqual(NO_UV_AREA);
    const first = await runJob(w, 'tangents', TOOLS.tangents, PARAMS, paths.first);
    expect(first.status, brief(first)).toBe('done');
    const turned = await runJob(w, 'tangents', TOOLS.tangents, PARAMS, paths.turned);
    expect(turned.status, brief(turned)).toBe('done');
    const [r1, r2] = [await storedReceipt(w, first), await storedReceipt(w, turned)];
    const [c1, c2] = [cornersOf(await storedMesh(w, first), 'TEXCOORD_0'), cornersOf(await storedMesh(w, turned), 'TEXCOORD_0')];
    const diff = differences(c1, c2);
    proof('ac7-two-hundred.json', { first: { outputs: first.outputs, receipt: r1 }, turned: { outputs: turned.outputs, receipt: r2 }, differences: diff.slice(0, 20) });
    expect([...(r1.degenerate as number[])].sort((a, b) => a - b), 'the first run\'s degenerate').toEqual(NO_UV_AREA);
    expect([...(r2.degenerate as number[])].sort((a, b) => a - b), 'the turned run\'s degenerate').toEqual(NO_UV_AREA.map((f) => FACES - 1 - f).sort((a, b) => a - b));
    expect(c1.length).toBe(3 * FACES);
    expect(c2.length).toBe(3 * FACES);
    expect(frameFaults(c1)).toEqual([]);
    expect(diff.slice(0, 20)).toEqual([]);
  }, 600_000);

  it('AC7 #1780.b6869dcd the planted lists-none tool fails geometry.tangents naming the 3 faces of no UV area, keeping nothing', async () => {
    const tool = await plant(w, 'tangents', 'lists-none');
    const ran = await runJob(w, 'tangents', tool, PARAMS, paths.first);
    proof('ac7-planted-lists-none.json', { reply: ran.outcome.value });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(TANGENT_CHECK);
    for (const f of NO_UV_AREA) expect(namesNumber(ran.reason, f), `the reason doesn't name face ${f}: ${ran.reason}`).toBe(true);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);

  it('AC7 #1780.b6869dcd the planted first-face tool gives the reversed and turned mesh other tangents and fails, naming the corner', async () => {
    const tool = await plant(w, 'tangents', 'first-face');
    const runs: JobRun[] = [await runJob(w, 'tangents', tool, PARAMS, paths.first), await runJob(w, 'tangents', tool, PARAMS, paths.turned)];
    proof('ac7-planted-first-face.json', { replies: runs.map((r) => r.outcome.value) });
    const failed = runs.filter((r) => r.status === 'failed');
    if (failed.length) {
      for (const r of failed) {
        expect(r.check, brief(r)).toBe(TANGENT_CHECK);
        expect(namedCorners(r.reason).length, `the reason names no corner: ${r.reason}`).toBeGreaterThan(0);
        expect(await keptNothing(w, r)).toEqual([]);
      }
      return;
    }
    for (const r of runs) expect(r.status, brief(r)).toBe('done');
    const [c1, c2] = [cornersOf(await storedMesh(w, runs[0]!), 'TEXCOORD_0'), cornersOf(await storedMesh(w, runs[1]!), 'TEXCOORD_0')];
    const diff = differences(c1, c2);
    proof('ac7-planted-first-face-differences.json', { differences: diff.slice(0, 20) });
    expect(diff.length, 'corners whose tangent differs between the two orders').toBeGreaterThan(0);
    expect(namedCorners(diff[0]!).length).toBe(1);
  }, 600_000);
});
