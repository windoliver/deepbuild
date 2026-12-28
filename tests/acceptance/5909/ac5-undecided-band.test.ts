import { expect, test } from 'vitest';
import { AC, BAND, HELD_OUT_SEED, LOCKED_RUNS, LOCKED_SEED, TIMEOUT, bandPlaytest, gateRun, heldOutOf, mustFail, openHub, runCheck, runSeed, scriptedReplica, seedsOf, sessionRun, shown, type Result } from './helpers.ts';
import { playtestSpec } from '../555/helpers.ts';

const LOOKS = 160;
const locked = new Map(seedsOf(LOCKED_SEED, LOOKS).map((seed, i) => [seed, i]));
const heldOut = new Map(seedsOf(HELD_OUT_SEED, LOOKS).map((seed, i) => [seed, i]));
const thirteenLockedAndNineteenHeldOut = (seed: number): boolean => (locked.has(seed) ? locked.get(seed)! < 13 : heldOut.has(seed) && heldOut.get(seed)! % 20 !== 19);

function heldOutBandUndecided(r: Result): void {
  const list = r.held_out ?? [];
  const reached = list.filter((h) => h.outcome['kind'] === 'reached').length;
  const said = r.failures.find((f) => f.message.startsWith('INCONCLUSIVE:') && /\bbot 0\b/.test(f.message) && f.message.includes(`${reached} of its ${list.length} held-out runs`));
  if (r.outcome !== 'uncounted' || !said) throw Error(`bot 0's band ${JSON.stringify(BAND)} was decided on runs other than its own held-out ones, ${reached} of ${list.length} reached: ${shown(r)}`);
}

test(`${AC[5]} a band the locked runs meet and the held-out runs leave undecided reads INCONCLUSIVE with the held-out count`, async () => {
  const replica = scriptedReplica(thirteenLockedAndNineteenHeldOut);
  const hub = await openHub(replica.pool);
  const input = bandPlaytest();

  const alone = await sessionRun(hub, input);
  expect(alone.outcome, `the 20 locked runs meet the band: ${shown(alone)}`).toBe('passed');

  const gate = await gateRun(hub, input);
  expect(gate.held_out?.length ?? 0, `the gate's result lists its held-out runs: ${shown(gate)}`).toBeGreaterThanOrEqual(20);
  heldOutOf(gate, 1, gate.held_out!.length);
  expect(gate.runs, 'the locked runs are reported apart').toHaveLength(LOCKED_RUNS);
  heldOutBandUndecided(gate);
}, TIMEOUT);

test(`${AC[5]} twin: a count that adds the two sets together decides the band and fails, naming the bot`, async () => {
  const replica = scriptedReplica(thirteenLockedAndNineteenHeldOut);
  const hub = await openHub(replica.pool);
  const gate = await gateRun(hub, bandPlaytest());
  expect(gate.held_out?.length ?? 0, `the gate's result lists its held-out runs: ${shown(gate)}`).toBeGreaterThanOrEqual(20);

  const both = [...seedsOf(LOCKED_SEED, 20), ...seedsOf(HELD_OUT_SEED, 20)].map(thirteenLockedAndNineteenHeldOut);
  const inOneSet = new Map(both.map((reached, i) => [runSeed(1, i), reached]));
  const oneSet = await openHub(scriptedReplica((seed) => inOneSet.get(seed) ?? false).pool);
  const added = await runCheck(oneSet, playtestSpec(bandPlaytest({ seed: 1, runs: 40 })));
  expect(added.outcome, `the two sets counted as one, 32 of 40, meet the band: ${shown(added)}`).toBe('passed');
  const planted: Result = { ...added, runs: gate.runs!, held_out: gate.held_out!.slice(0, 20) };
  expect(await mustFail(() => heldOutBandUndecided(planted))).toMatch(/\bbot 0\b/);
}, TIMEOUT);
