import { describe, expect, it } from 'vitest';
import { AC, BOUNDS_ROAM, PUBLISHED, SEED, TRAP_CELL, TRAP_DEEP, TRAP_SHALLOW, roamer } from './fixtures.ts';
import { TIMEOUT, findingsOf, keep, locked, logicBin, playtest, prebuild, shown, stage } from './helpers.ts';
import type { Level } from './fixtures.ts';

prebuild(() => { logicBin(); });

const BUDGET = 3000;
async function roamed(level: Level) {
  const s = await stage();
  const { at, g } = await keep(level);
  const r = await playtest(s, { piece: at, bots: [roamer({ kill_y: -5, bounds: BOUNDS_ROAM, report: ['trapped'] })], runs: 2, seed: SEED, span: { steps: BUDGET }, always: PUBLISHED, play: await locked(g) });
  return { r, findings: findingsOf(r) };
}

describe(`${AC[11]} the roamer reports a cell no round can leave`, () => {
  it(`${AC[11]} a planted level with a 1 m pit whose walls are 1.2 m, higher than the jump, reports trapped at the pit's cell`, async () => {
    const { r, findings } = await roamed(TRAP_DEEP);
    const trapped = findings.filter((f) => f.kind === 'trapped');
    expect(trapped.some((f) => f.cell?.[0] === TRAP_CELL[0] && f.cell?.[2] === TRAP_CELL[1] && f.track.length > 0), `a trapped finding names the pit's cell (${TRAP_CELL.join(', ')}) with the track that reaches it: ${JSON.stringify(trapped.map((f) => [f.run, f.cell]))}`).toBe(true);
    expect(r.failures.some((f) => f.message.startsWith('playtest.trapped')), `the requirement lists trapped, so the finding fails it: ${shown(r)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[11]} the same level with a 0.8 m wall reports nothing`, async () => {
    const { r, findings } = await roamed(TRAP_SHALLOW);
    expect([findings.map((f) => [f.run, f.kind, f.cell]), r.testsRun], `the roamer reports nothing over 2 runs: ${shown(r)}`).toEqual([[], 2]);
  }, TIMEOUT);
});
