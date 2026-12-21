import { describe, expect, it } from 'vitest';
import { CLOSE, FIRE, lockPiece } from './fixtures.ts';
import {
  DOC, IN_P1, TIMEOUT, appendedOf, arr, atStep, caught, criterion, isLockEnd, isObject, isPress, isRelease, listed, lockOf, logicOf, named, none,
  obj, prebuild, presented, putEvidence, runShow, scenario, sealRefusalOf, serialOf, show, Script, trackOf, useTemp, valuesAt,
  type Entry, type JsonObject, type LockState, type LogicStep,
} from './helpers.ts';

const C3 = criterion(3, `With the pointer locked and fire held, Esc at step 300 writes one lock end with cause Esc carrying Esc's serial, and nothing else for Esc, so a fixture logic that pauses on a lock end is paused from step 300, while fire, still held with focus on the piece, releases at its own key-up at step 330; a planted router that writes no lock end leaves the fixture running and fails, naming the step, and a planted one that stamps the lock end with no serial fails the control kit's input part, naming the entry`);

prebuild();
const temp = useTemp();

interface LockRun { escSerial: number | null; escWrote: Entry[]; escUpWrote: Entry[]; fireUpSerial: number | null; before: LockState; after: LockState; track: Entry[]; steps: LogicStep[] }

function playLock(planted?: string): LockRun {
  const evidence = temp();
  const p = lockPiece();
  for (const prog of p.programs) putEvidence(evidence, prog.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), p.document);
  s.click(IN_P1, atStep(50));
  const before = s.lock();
  s.key('KeyF', 'down', atStep(200));
  const esc = s.key('Escape', 'down', atStep(300));
  const escUp = s.key('Escape', 'up', atStep(305));
  const fireUp = s.key('KeyF', 'up', atStep(330));
  const after = s.lock();
  const track = s.track(DOC(1));
  const logic = s.logic(DOC(1), 400);
  const what = `the lock fixture${planted ? ` under ${planted}` : ''}`;
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, planted ? { planted } : {}), what);
  presented(r[shown]!, what);
  return {
    escSerial: serialOf(r[esc]!), escWrote: appendedOf(r[esc]!, `${what}: Esc`), escUpWrote: appendedOf(r[escUp]!, `${what}: Esc's key-up`),
    fireUpSerial: serialOf(r[fireUp]!), before: lockOf(r[before]!, `${what}: before Esc`), after: lockOf(r[after]!, `${what}: after Esc`),
    track: trackOf(r[track]!, what).entries, steps: logicOf(r[logic]!, what),
  };
}

function lockFailures(run: LockRun): string[] {
  const out: string[] = [];
  if (!isObject(run.before.held)) out.push(`the pointer is not locked before Esc: ${show(run.before.held)}`);
  if (run.escSerial === null) out.push('Esc at step 300 carries no gesture serial');
  const ends = run.escWrote.filter(isLockEnd);
  if (ends.length !== 1) out.push(`Esc at step 300 writes ${ends.length} lock ends, not one: ${listed(run.escWrote)}`);
  for (const e of ends) {
    if (e.step !== 300) out.push(`${named(e)} is stamped at step ${e.step}, not 300`);
    if (e.writer !== 'you' || e.serial === null || e.serial !== run.escSerial) out.push(`${named(e)} is written by ${e.writer} with serial ${e.serial ?? 'none'}, not yours with Esc's serial ${run.escSerial ?? 'none'}`);
  }
  const more = run.escWrote.filter((e) => !isLockEnd(e));
  if (more.length > 0) out.push(`Esc at step 300 writes more than its lock end: ${listed(more)}`);
  if (run.escUpWrote.length > 0) out.push(`Esc's key-up at step 305 writes ${listed(run.escUpWrote)}`);
  const closes = run.track.filter((e) => isPress(e, CLOSE) || isRelease(e, CLOSE));
  if (closes.length > 0) out.push(`Esc writes the action close: ${listed(closes)}`);
  const trackEnds = run.track.filter(isLockEnd);
  if (trackEnds.length !== 1) out.push(`the track holds ${trackEnds.length} lock ends, not one: ${listed(trackEnds)}`);
  const released = run.track.filter((e) => isRelease(e, FIRE));
  if (released.length !== 1 || released[0]!.step !== 330) out.push(`fire's releases are ${listed(released)}, not one at step 330`);
  for (const e of released.filter((x) => x.step === 330)) {
    if (e.writer !== 'you' || e.serial === null || e.serial !== run.fireUpSerial) out.push(`${named(e)} carries serial ${e.serial ?? 'none'}, not its key-up's ${run.fireUpSerial ?? 'none'}`);
  }
  const pressed = run.track.filter((e) => isPress(e, FIRE));
  if (pressed.length !== 1 || pressed[0]!.step !== 200) out.push(`fire's presses are ${listed(pressed)}, not one at step 200`);
  const escEnd = run.after.ends.find((x) => x.cause === 'esc');
  if (isObject(run.after.held) || !escEnd || escEnd.serial !== run.escSerial) out.push(`the pointer lock after Esc is ${show(run.after.held)}, its release ${show(escEnd ?? null)}, not ended by Esc with its serial ${run.escSerial ?? 'none'}`);
  const paused = (k: number): number | undefined => valuesAt(run.steps, k, 'paused')?.[0];
  if (paused(299) !== 0) out.push(`the fixture is paused before step 300: paused ${paused(299)} at step 299`);
  const running = [...Array(100).keys()].map((i) => 300 + i).find((k) => paused(k) !== 1);
  if (running !== undefined) out.push(`the fixture is still running at step ${running}: paused ${paused(running) ?? 'missing'}`);
  const ticks = (k: number): number | undefined => valuesAt(run.steps, k, 'ticks')?.[0];
  if (ticks(399) === undefined || ticks(399) !== ticks(299)) out.push(`the fixture ticks on after step 300: ${ticks(299)} at step 299, ${ticks(399)} at step 399`);
  const held = (k: number): number | undefined => valuesAt(run.steps, k, 'held')?.[FIRE];
  if (held(329) !== 1 || held(330) !== 0) out.push(`fire reads as held ${held(329)} at step 329 and ${held(330)} at step 330, not 1 then 0`);
  return out;
}

describe(C3, () => {
  it(`${C3}: Esc ends the lock with one lock end carrying its serial, the fixture pauses from step 300, fire releases at step 330; the planted router that writes no lock end fails naming the step`, () => {
    none(lockFailures(playLock()), 'the lock fixture');
    caught(lockFailures(playLock('router_writes_no_lock_end')), /still running at step 300(?!\d)/, 'router_writes_no_lock_end');
  }, TIMEOUT);

  it(`${C3}: the control kit's input part passes the actions kind, and fails a lock end stamped with no serial, naming the entry`, () => {
    const evidence = temp();
    const [reply] = runShow(scenario(evidence, [], [{ call: 'registries', at: 1 }]), 'the registries');
    const regs = arr(obj(reply, 'the registries reply')['registries'], 'registries').filter((x): x is JsonObject => isObject(x));
    const control = regs.find((x) => x['name'] === 'control@1');
    expect(control, `control@1 is listed: ${regs.map((x) => String(x['name'])).join(', ')}`).toBeDefined();
    const actions = arr(control!['entries'], 'control@1 entries').filter((x): x is JsonObject => isObject(x)).find((x) => x['name'] === 'actions');
    expect(actions, 'control@1 lists the kind actions').toBeDefined();
    const kit = obj(actions!['kit'], 'the actions entry kit');
    const input = arr(kit['rules'], 'kit rules').filter((x): x is JsonObject => isObject(x)).find((x) => x['rule'] === 'input');
    expect([kit['verdict'], input?.['verdict']], `the actions kind passes its kit and its input part: ${show(kit)}`).toEqual(['PASS', 'PASS']);

    const refusal = sealRefusalOf('input_lock_end_without_serial', 'input_lock_end_without_serial');
    const text = show(refusal, 20_000);
    expect(refusal['registry'], `the refusal names control@1: ${text}`).toBe('control@1');
    expect(show(refusal['entries'] ?? null), `the refusal names the kind actions: ${text}`).toMatch(/actions/);
    expect(show(refusal['rules'] ?? null), `the refusal names the input part: ${text}`).toMatch(/input/);
    expect(text, 'the refusal names the lock end entry stamped with no serial').toMatch(/lock_end/);
  }, TIMEOUT);
});
