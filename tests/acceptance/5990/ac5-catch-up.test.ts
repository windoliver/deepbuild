import { describe, expect, it } from 'vitest';
import { driver } from '../923/fixtures.ts';
import { AC, CHASE_GRID, CHASE_QUERY, LAP, LINE, PLANTS, playerIface } from './fixtures.ts';
import { TIMEOUT, claimRefusal, fromStart, lockPlay, logicBin, none, planted, playtest, prebuild, raceInput, racedOf, runsOf, shown, stage, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const PLAYER = 0, RIVAL = 1;
async function chase(s: Stage): Promise<{ lead: number[]; rivalLaps: number[]; r: Awaited<ReturnType<typeof playtest>> }> {
  const at = s.keep(CHASE_GRID, CHASE_QUERY);
  const from = s.plays.length;
  const r = await playtest(s, raceInput(at, { runs: 1, span: 130, bots: [driver({ line: LINE, grip_use: 0.5 })], play: await lockPlay(playerIface()) }));
  const [run] = runsOf(s, at, from, 1);
  expect(run, `the replica played the run: ${shown(r)}`).toBeDefined();
  const c = racedOf(run!.reply, 2);
  return {
    r,
    lead: c.progress.map((p) => p[RIVAL]! - p[PLAYER]!),
    rivalLaps: c.progress.map((_, k) => fromStart(c, RIVAL, k) / LAP),
  };
}

describe(`${AC[5]} catch-up holds a rival's lead on the driven player inside its band`, () => {
  it(`${AC[5]} with the player's car driven at grip_use 0.5, a rival at skill 0.8 with catch_up {lead: 60, ease: 0.25} keeps its lead within [30, 90] m over laps 3 to 6, once past 60 m`, async () => {
    const { r, lead, rivalLaps } = await chase(await stage());
    expect([r.outcome, r.failures.map((f) => f.message)], `the run passes race.on_course and race.ram: ${shown(r)}`).toEqual(['passed', []]);
    expect(rivalLaps[rivalLaps.length - 1], 'the rival finishes six laps inside the run').toBeGreaterThanOrEqual(6);
    const past = lead.findIndex((d) => d > 60);
    expect(past, 'the rival\'s lead first passes 60 m').toBeGreaterThan(0);
    none(lead.map((d, k) => (k >= past && rivalLaps[k]! >= 2 && rivalLaps[k]! < 6 && (d < 30 || d > 90) ? `step ${k} (lap ${Math.floor(rivalLaps[k]!) + 1}): lead ${d.toFixed(1)} m` : '')).filter(Boolean).slice(0, 8), 'the lead stays within [30, 90] m over laps 3 to 6');
  }, TIMEOUT);

  it(`${AC[5]} a planted library that ignores catch_up passes 200 m by lap 6 and fails the fixture, naming the lap`, async () => {
    const { lead, rivalLaps } = await chase(await planted(PLANTS.catchUp));
    const lap6 = rivalLaps.findIndex((l) => l >= 6);
    const by = lap6 > 0 ? lap6 : lead.length;
    expect(Math.max(...lead.slice(0, by)), 'the rival\'s lead passes 200 m by the end of its lap 6').toBeGreaterThan(200);
    const named = claimRefusal(PLANTS.catchUp);
    expect(Number.isInteger(named['lap']), `the fixture's failure names the lap: ${JSON.stringify(named)}`).toBe(true);
  }, TIMEOUT);
});
