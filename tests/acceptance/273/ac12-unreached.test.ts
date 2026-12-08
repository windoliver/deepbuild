import { describe, expect, it } from 'vitest';
import { centre, readNav } from '../271/graph.ts';
import { AC, BOUNDS_ROAM, OPEN, PUBLISHED, ROOM, ROOM_INSIDE, SEED, roamer, type Level } from './fixtures.ts';
import { TIMEOUT, findingsOf, keep, locked, logicBin, playtest, prebuild, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const BUDGET = 6000;
async function roamed(level: Level) {
  const s = await stage();
  const { at, g } = await keep(level);
  const r = await playtest(s, { piece: at, bots: [roamer({ kill_y: -5, bounds: BOUNDS_ROAM, report: ['unreached'] })], runs: 2, seed: SEED, span: { steps: BUDGET }, always: PUBLISHED, play: await locked(g) });
  return { r, g };
}

describe(`${AC[12]} the roamer reports navigation nodes no archived cell covers`, () => {
  it(`${AC[12]} a planted level with a walled 2 × 2 m room holding three navigation nodes reports those three as unreached`, async () => {
    const { r, g } = await roamed(ROOM);
    const nav = readNav(g.graph);
    const inside = nav.nodes.flatMap((_, k) => {
      const [x, , z] = centre(nav, k);
      return x > ROOM_INSIDE.x[0] && x < ROOM_INSIDE.x[1] && z > ROOM_INSIDE.z[0] && z < ROOM_INSIDE.z[1] ? [k] : [];
    });
    expect(inside.length, 'the baked graph holds three nodes inside the walled room').toBe(3);
    const findings = findingsOf(r);
    for (const run of ['bot 0 run 0', 'bot 0 run 1']) {
      const nodes = findings.filter((f) => f.run === run && f.kind === 'unreached').flatMap((f) => f.nodes ?? []);
      expect([...new Set(nodes)].sort((a, b) => a - b), `${run} reports the room's three nodes as unreached, and no other: ${shown(r)}`).toEqual(inside);
    }
  }, TIMEOUT);

  it(`${AC[12]} the clean level reports none unreached`, async () => {
    const { r } = await roamed(OPEN);
    const findings = findingsOf(r);
    expect([findings.filter((f) => f.kind === 'unreached').map((f) => [f.run, f.nodes]), r.testsRun], `the roamer reports no unreached node over 2 runs: ${shown(r)}`).toEqual([[], 2]);
  }, TIMEOUT);
});
