import { beforeAll, describe, expect, it } from 'vitest';
import {
  CONSTRAINTS, LOCKED, LOCKED_DENSITY, TOOLS, attribute, brief, chartGapPx, charts, facesOf, glbOf, keptNothing, layout, lockedAmongThree, namesNear, openWorld, plant, proof, runJob, storedMesh, writeInput,
  type World,
} from './helpers.ts';

const RESOLUTION = 1024;
const PADDING = 4;
const PARAMS = { uv: 'uv1', texel_density: LOCKED_DENSITY, padding: PADDING, resolution: RESOLUTION, lock: [LOCKED.face] };
const SLIDE = 4 / RESOLUTION;

describe('AC2 #1780.201e9fb7 A chart on [0.1, 0.3] × [0.1, 0.3] named by lock, among three unlocked charts, keeps every corner within 1e-6 with no other chart within 4 px at 1,024 px; a packer that slides it 4 px fails lock_error naming the chart and the move', () => {
  let w: World;
  let path: string;
  beforeAll(async () => {
    w = await openWorld(['unwrap']);
    path = writeInput(w, 'locked', glbOf(lockedAmongThree()));
  }, 600_000);

  it('AC2 #1780.201e9fb7 the locked chart comes back with every corner where the input\'s uv1 holds it, the three others at least 4 px from it, and lock_error under 1e-6', async () => {
    const input = lockedAmongThree();
    const ran = await runJob(w, 'unwrap', TOOLS.unwrap, PARAMS, path);
    expect(ran.status, brief(ran)).toBe('done');
    expect(typeof ran.receipt.lock_error, `the reply's receipt reads no lock_error: ${brief(ran)}`).toBe('number');
    expect(ran.receipt.lock_error).toBeLessThan(1e-6);
    const out = await storedMesh(w, ran);
    const faces = facesOf(out);
    expect(faces.length).toBe(input.faces.length);
    const moves = LOCKED.faces.flatMap((k) => attribute(out, faces[k]!, 'TEXCOORD_1').map((uv, c) => {
      const was = input.uv1![input.faces[k]![c]!]!;
      return { face: k, corner: c, was, now: uv, move: Math.hypot(uv[0]! - was[0]!, uv[1]! - was[1]!) };
    }));
    const all = charts(out);
    const locked = all.find((c) => c.includes(LOCKED.face))!;
    const gaps = all.filter((c) => c !== locked).map((c) => ({ chart: c, px: chartGapPx(out, locked, c, RESOLUTION) }));
    const l = layout(out, RESOLUTION);
    proof('ac2-locked.json', { outputs: ran.outputs, receipt: ran.receipt, moves, gaps });
    expect(moves.filter((m) => m.move > 1e-6), 'locked corners that moved').toEqual([]);
    expect([...locked].sort((a, b) => a - b), 'the locked chart\'s faces in the output').toEqual([...LOCKED.faces]);
    expect(all.length, 'charts in the output').toBe(4);
    expect(gaps.filter((g) => g.px < PADDING - 1e-4), 'charts within 4 px of the locked one').toEqual([]);
    expect({ flipped: l.flipped, outside: l.outside }).toEqual({ flipped: [], outside: [] });
  }, 600_000);

  it('AC2 #1780.201e9fb7 the planted slides-lock packer fails unwrap.constraints naming the chart of face 2 and its 4 px move, keeping nothing', async () => {
    const tool = await plant(w, 'unwrap', 'slides-lock');
    const ran = await runJob(w, 'unwrap', tool, PARAMS, path);
    proof('ac2-planted-slides-lock.json', { reply: ran.outcome.value });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(CONSTRAINTS);
    expect(ran.reason).toContain(`the chart of face ${LOCKED.face}`);
    expect(namesNear(ran.reason, SLIDE, 1e-4), `the reason names no move near ${SLIDE}: ${ran.reason}`).toBe(true);
    expect(Math.abs(Number(ran.receipt.lock_error) - SLIDE), `lock_error ${ran.receipt.lock_error}, not the 4 px slide ${SLIDE}`).toBeLessThan(1e-6);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);
});
