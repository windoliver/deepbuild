import { describe, expect, it } from 'vitest';
import {
  AC, FULL, STEER, TIMEOUT, firstParted, none, playMatch, rollbacksOf, sameHashes, show, useBuilds, useChildren, useCleanup, useTemp, walkPiece, walkProgram,
  type MatchAsk, type Plays,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 200;
const DISTANCE = 2;
const inputs = (p: number): Plays[string] => Array.from({ length: STEPS }, (_, i) => ({ step: i, control: STEER, value: 0.25 * ((i + p) % 4) }));
const PLAYS: Plays = { '1': inputs(1), '2': inputs(2) };
const held = { seed: 554, back: { exactly: DISTANCE } } as const;
const ask = (o: Pick<MatchAsk, 'relay' | 'check' | 'planted'> = {}): MatchAsk => ({
  document: walkPiece({ delay: 0 }), programs: [walkProgram()], steps: STEPS, plays: PLAYS, ...o,
});

describe('the upstream rollback library\'s sync-test session, on our paged walk', () => {
  it(`${AC[4]} with every message held back exactly 2 steps every step rolls back over the page map, lands on the on-time run, and two runs agree`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'the oracle: the sync test, on time', ask());
    const one = await playMatch(builds.show(), temp(), 'the oracle: the sync test, run 1', ask({ relay: held, check: 'net.rollback' }));
    const two = await playMatch(builds.show(), temp(), 'the oracle: the sync test, run 2', ask({ relay: held, check: 'net.rollback' }));
    const f: string[] = [];
    if (one.check!.verdict !== 'PASS') f.push(`net.rollback gives ${one.check!.verdict}: ${show(one.check!.failures, 600)}`);
    for (const c of one.copies) {
      if (rollbacksOf(c, 'the oracle').length < STEPS - 20) f.push(`copy ${c.player} rolled back ${c.rollbacks} times in ${STEPS} steps, not about every step`);
      f.push(...sameHashes(c, onTime.copies[c.player - 1]!, `copy ${c.player} and the on-time run`, STEPS - 10));
      f.push(...sameHashes(c, two.copies[c.player - 1]!, `copy ${c.player} in two runs`, STEPS - 10));
    }
    none(f, 'a rollback every step over the page map, deterministic');
  }, TIMEOUT);

  it(`${AC[4]} a game whose state doesn't survive a load, the rollback that keeps a replaced step's map entry, fails net.rollback naming the step and the page`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'the oracle: the sync test, on time', ask());
    const twin = await playMatch(builds.show(), temp(), 'the oracle: the sync test, planted', ask({ relay: held, check: 'net.rollback', planted: 'net_keeps_replaced_map_entry' }));
    const parted = firstParted(twin.copies, onTime.copies);
    expect(twin.check!.verdict, `the planted rollback fails net.rollback: ${show(twin.check!.raw, 600)}`).toBe('FAIL');
    const named = twin.check!.failures.find((x) => x['step'] === parted && Number.isInteger(x['page']));
    expect(named, `a failure names step ${String(parted)} and the page: ${show(twin.check!.failures, 600)}`).toBeDefined();
  }, TIMEOUT);
});
