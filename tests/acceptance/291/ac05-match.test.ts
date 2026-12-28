import { describe, expect, it } from 'vitest';
import {
  DOC, Script, TIMEOUT, caught, copiesOf, criterion, fmt, isPress, isRelease, listed, logicOf, none, prebuild, presented, putEvidence, runShow, scenario, useTemp, valueAt,
  type Copy, type JsonObject, type JsonValue, type LogicStep,
} from './helpers.ts';
import { DELAY, STEP_METRES, WALK, matchPiece } from './fixtures.ts';

const CRITERION = "In a two-copy match through the test relay with delay 2 and 60 ms each way, player 2 holds W for 2 s: player 1's copy takes two entries for the hold and rolls back at most twice for it, and both copies' full-state hashes match at every hash step; a planted prediction that takes a missing entry as a release rolls back at each of player 2's messages over the hold and fails, naming the rollback count";
const AC = criterion(5, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const STEPS = 360;
const HOLD_FROM = 120;
const HOLD_STEPS = 120;
const LATENCY_MS = 60;
const MOST_ROLLBACKS = 2;
const PLANTED = 'net_predicts_release';
const PLAYS = {
  2: [
    { step: HOLD_FROM, control: 'moves', value: { action: WALK, repeat: 0 } },
    { step: HOLD_FROM + HOLD_STEPS, control: 'moves', value: { release: WALK } },
  ],
};

function matched(planted?: string): Copy[] {
  const evidence = temp();
  const { document, programs } = matchPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), document);
  const match = s.call({ call: 'match', doc: DOC(1), steps: STEPS, plays: PLAYS as unknown as JsonObject, relay: { seed: 291, latency: [LATENCY_MS, LATENCY_MS] } });
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, planted ? { planted } : {}), `player 2 holds W for 2 s in a two-copy match${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, 'the match fixture');
  return copiesOf(r[match]!, 'the match');
}

function replayed(track: JsonValue[]): LogicStep[] {
  const evidence = temp();
  const { document, programs } = matchPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(2), document);
  const logic = s.logic(DOC(2), STEPS, { track });
  const r = runShow(scenario(evidence, [{ doc: DOC(2) }], s.calls), 'the fixture logic over player 1\'s record');
  presented(r[shown]!, 'the match fixture, for the logic run');
  return logicOf(r[logic]!, 'the logic run over player 1\'s record');
}

function rollbackFailures(one: Copy): string[] {
  return one.rollbacks > MOST_ROLLBACKS ? [`player 1's copy rolls back ${one.rollbacks} times for player 2's hold, want at most ${MOST_ROLLBACKS}: no entry means unchanged, so only the hold's two entries can come late`] : [];
}

function matchFailures(copies: Copy[]): string[] {
  const failures: string[] = [];
  const [one, two] = copies;
  if (copies.length !== 2 || one?.player !== 1 || two?.player !== 2) return [`the match reports copies for players ${copies.map((c) => c.player).join(', ')}, want 1 and 2`];
  const hold = one.track.filter((e) => e.player === 2 && e.control === 'moves');
  if (hold.length !== 2 || !isPress(hold[0]!, WALK) || !isRelease(hold[1]!, WALK)) failures.push(`player 1's copy takes ${hold.length} entries for player 2's hold (${listed(hold)}), want two: walk's press and its release`);
  else if (Math.round(hold[1]!.step - hold[0]!.step) !== HOLD_STEPS) failures.push(`player 1's copy takes the hold's release ${fmt(hold[1]!.step - hold[0]!.step)} steps after its press, want ${HOLD_STEPS} (2 s)`);
  failures.push(...rollbackFailures(one));
  const theirs = new Map(two.hashes.map((h) => [h.step, h.hash]));
  const common = one.hashes.filter((h) => theirs.has(h.step));
  if (common.length < HOLD_FROM + HOLD_STEPS + 2 * DELAY) failures.push(`the copies share full-state hashes at ${common.length} steps, want every step from 0 through the hold's end at least (${HOLD_FROM + HOLD_STEPS + 2 * DELAY})`);
  const parted = common.find((h) => theirs.get(h.step) !== h.hash);
  if (parted) failures.push(`the copies' full-state hashes part at step ${parted.step}: ${parted.hash} and ${theirs.get(parted.step)}`);
  return failures;
}

describe(`${AC} a held key in a match`, () => {
  it(`${AC} player 2 holds W for 2 s: player 1's copy takes two entries for the hold and rolls back at most twice for it, and both copies' full-state hashes match at every hash step`, () => {
    const copies = matched();
    const failures = matchFailures(copies);
    const one = copies.find((c) => c.player === 1);
    if (one) {
      const steps = replayed(one.rawTrack);
      const body = valueAt(steps, STEPS - 1, 'body', 'the logic run');
      if (Math.abs(body - STEP_METRES * HOLD_STEPS) > 1e-9) failures.push(`the fixture logic over player 1's record walks the body ${fmt(body)} m, want ${fmt(STEP_METRES * HOLD_STEPS)} m: W held for ${HOLD_STEPS} steps, a level from its press to its release`);
    }
    none(failures, 'player 2\'s hold in the match');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a prediction that takes a missing entry as a release rolls back at each of player 2's messages over the hold and fails, naming the rollback count`, () => {
    const copies = matched(PLANTED);
    const one = copies.find((c) => c.player === 1);
    expect(one, `planted ${PLANTED}: the match reports player 1's copy`).toBeDefined();
    caught(rollbackFailures(one!), new RegExp(`rolls back ${one!.rollbacks} times`), `planted ${PLANTED}`);
    expect(one!.rollbacks, `planted ${PLANTED}: player 1's copy rolls back at each of player 2's messages over the hold, far more than the hold's two entries`).toBeGreaterThan(HOLD_STEPS / 4);
  }, TIMEOUT);
});
