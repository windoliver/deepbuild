import { describe, expect, it } from 'vitest';
import {
  MOVES, PLANTED_APPLIES_EVERY_ENTRY, PLATFORMER, Script, TIMEOUT, airborneJumpFailures, appliedJumpFailures, inputRead, platformerDocument, presented,
  runShow, scenario, trackOf, useDeepShow, useScratch, type InputRead, type Track,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const FIRST_PRESS = 30;
const LAST_PRESS = 160;

function pressingEveryStep(): Script {
  const s = new Script(PLATFORMER, platformerDocument());
  for (let k = FIRST_PRESS; k <= LAST_PRESS; k++) s.key('Space', ' ', k);
  return s;
}

function readEveryPress(planted?: string): { track: Track; reads: InputRead[] } {
  const evidence = scratch();
  const first = pressingEveryStep();
  const at = first.track();
  const replies = runShow(bin(), scenario(evidence, PLATFORMER, first.calls), 'the ledge pressed every step', planted);
  presented(replies[0]!, 'the ledge');
  const track = trackOf(replies[at]!, 'the ledge\'s track');
  const presses = track.entries.filter((e) => e.control === MOVES);
  expect(presses.length, 'each Space press made one entry on the actions control').toBe(LAST_PRESS - FIRST_PRESS + 1);
  const second = pressingEveryStep();
  second.track();
  const asked = presses.map((e) => second.read(track.hash, e));
  const again = runShow(bin(), scenario(evidence, PLATFORMER, second.calls), 'the ledge\'s presses read', planted);
  const reads = asked.map((i, n) => inputRead(again[i]!, `the press entry {step ${presses[n]!.step}, seq ${presses[n]!.seq}}`));
  return { track, reads: reads.sort((a, b) => a.stamped - b.stamped) };
}

const applied = (r: InputRead): boolean => appliedJumpFailures(r).length === 0;

describe('#5873.dd46b5a6: a jump pressed in the air reads not_grounded, the same press one step after landing reads applied', () => {
  it('#5873.dd46b5a6 a press while the character is in the air reads dropped world_input with not_applied not_grounded naming the step and the body, and the press one step after landing applies and lists the body\'s velocity among what changed', () => {
    const { reads } = readEveryPress();
    const takeOff = reads.findIndex(applied);
    expect(takeOff, `one press of Space on the ground jumps: ${reads.slice(0, 3).map((r) => JSON.stringify(r.raw).slice(0, 400)).join(' ')}`).toBeGreaterThanOrEqual(0);
    const landing = reads.findIndex((r, i) => i > takeOff + 1 && applied(r));
    expect(landing, 'a later press applies again once the body is back on the ground').toBeGreaterThan(takeOff + 1);
    const inAir = reads.slice(takeOff + 1, landing);
    expect(inAir.flatMap(airborneJumpFailures), 'every press between take-off and landing reads not_grounded on the body').toEqual([]);
    const before = reads[landing - 1]!;
    const after = reads[landing]!;
    expect(after.stamped - before.stamped, 'the applied press is one step after the last press in the air').toBe(1);
    expect(appliedJumpFailures(after), 'the press one step after landing applies and lists the body\'s velocity among what changed').toEqual([]);
  }, TIMEOUT);

  it('#5873.dd46b5a6 planted twin: a read that reports every stamped entry as applied fails the in-air check, naming the step', () => {
    const real = readEveryPress();
    const takeOff = real.reads.findIndex(applied);
    const inAir = real.reads[takeOff + 5]!;
    expect(airborneJumpFailures(inAir), 'the real read of a press five steps after take-off reads not_grounded').toEqual([]);
    const planted = readEveryPress(PLANTED_APPLIES_EVERY_ENTRY);
    const same = planted.reads.find((r) => r.stamped === inAir.stamped)!;
    const failures = airborneJumpFailures(same);
    expect(failures.length, 'the planted read is caught').toBeGreaterThan(0);
    expect(failures.join('\n'), 'the failure names the step').toContain(`step ${inAir.stamped}`);
  }, TIMEOUT);
});
