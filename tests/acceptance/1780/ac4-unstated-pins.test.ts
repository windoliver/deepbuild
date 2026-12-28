import { beforeAll, describe, expect, it } from 'vitest';
import { PLATE_DENSITY_UV_PER_M, PLATE_PINS, TOOLS, brief, glbOf, keptNothing, openWorld, plate, proof, runJob, writeInput, type World } from './helpers.ts';

describe('AC4 #1780.577bfe37 A job with pins on a tool that states no constraints is refused, naming the tool and pins', () => {
  let w: World;
  beforeAll(async () => { w = await openWorld(['unwrap']); }, 600_000);

  it('AC4 #1780.577bfe37 pins on xatlas@1.1.0, which states neither pins nor lock, are refused naming xatlas@1.1.0 and pins, and the tool never starts', async () => {
    const path = writeInput(w, 'plate', glbOf(plate()));
    const ran = await runJob(w, 'unwrap', TOOLS.xatlas, { uv: 'uv1', texel_density: PLATE_DENSITY_UV_PER_M * 1024, padding: 4, resolution: 1024, pins: PLATE_PINS }, path);
    proof('ac4-xatlas-pins.json', { reply: ran.outcome.value, started: ran.started });
    expect(ran.status, brief(ran)).toBe('refused');
    expect(ran.reason).toContain(TOOLS.xatlas);
    expect(ran.reason).toContain('pins');
    expect(ran.started, `process.starting events in the spawn log since the call: ${brief(ran)}`).toBe(0);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);
});
