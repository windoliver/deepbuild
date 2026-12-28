import { describe, expect, it } from 'vitest';
import { WINDOW, steerPlays, walkPiece, walkProgram } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, firstParted, none, playMatch, rollbacksOf, sameHashes, show, useBuilds, useChildren, useCleanup, useTemp,
  type MatchAsk,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 600;
const held = { seed: 554, back: { up_to: WINDOW } } as const;
const ask = (o: Pick<MatchAsk, 'relay' | 'check' | 'planted'> = {}): MatchAsk => ({
  document: walkPiece(), programs: [walkProgram()], steps: STEPS, plays: steerPlays(STEPS, 3), ...o,
});

describe(`${AC[4]} rollback over a world's page map`, () => {
  it(`${AC[4]} with moves inside the rollback window net.rollback passes and both copies reach the same full-state hash at every confirmed step`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'AC4: the paged walk, on time', ask());
    const m = await playMatch(builds.show(), temp(), 'AC4: the paged walk, held back', ask({ relay: held, check: 'net.rollback' }));
    const f: string[] = [];
    if (m.check!.verdict !== 'PASS') f.push(`net.rollback gives ${m.check!.verdict}: ${show(m.check!.failures, 800)}`);
    for (const c of m.copies) {
      if (!rollbacksOf(c, 'AC4').length) f.push(`copy ${c.player} never rolled back`);
      f.push(...sameHashes(c, onTime.copies[c.player - 1]!, `AC4: copy ${c.player} and the on-time run`, STEPS - 2 * WINDOW));
    }
    f.push(...sameHashes(m.copies[0]!, m.copies[1]!, 'AC4: copy 1 and copy 2', STEPS - 2 * WINDOW));
    none(f, 'AC4: rollback over the page map');
  }, TIMEOUT);

  it(`${AC[4]} a planted rollback that keeps a replaced step's map entry fails net.rollback, naming the step and the page`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'AC4: the paged walk, on time', ask());
    const m = await playMatch(builds.show(), temp(), 'AC4: the paged walk, planted', ask({ relay: held, check: 'net.rollback', planted: 'net_keeps_replaced_map_entry' }));
    const parted = firstParted(m.copies, onTime.copies);
    expect(m.check!.verdict, `AC4 planted: net.rollback fails the rollback that keeps a replaced map entry: ${show(m.check!.raw, 800)}`).toBe('FAIL');
    const named = m.check!.failures.find((x) => x['step'] === parted && Number.isInteger(x['page']) && Number(x['page']) >= 0 && Number(x['page']) < 1024);
    expect(named, `AC4 planted: a failure names step ${String(parted)}, the first its copies part from the on-time run, and the page: ${show(m.check!.failures, 800)}`).toBeDefined();
  }, TIMEOUT);
});
