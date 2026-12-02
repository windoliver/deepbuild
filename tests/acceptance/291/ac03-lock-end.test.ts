import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, appendedOf, arr, atStep, caught, criterion, isLockEnd, isObject, isPress, isRelease, listed, lockOf, logicOf, named, none, prebuild, presented,
  putEvidence, runShow, scenario, sealRefusalOf, serialOf, show, trackOf, useTemp, valueAt, word, yours, type Entry, type JsonObject, type LockState, type LogicStep,
} from './helpers.ts';
import { FIRE, lockPiece } from './fixtures.ts';

const CRITERION = "With the pointer locked and fire held, Esc at step 300 writes one lock end with cause Esc carrying Esc's serial, and nothing else for Esc, so a fixture logic that pauses on a lock end is paused from step 300, while fire, still held with focus on the piece, releases at its own key-up at step 330; a planted router that writes no lock end leaves the fixture running and fails, naming the step, and a planted one that stamps the lock end with no serial fails the control kit's input part, naming the entry";
const AC = criterion(3, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const CENTRE: [number, number] = [240, 120];
const LOCK_STEP = 200;
const FIRE_STEP = 250;
const ESC_STEP = 300;
const LET_GO_STEP = 330;
const STEPS = 360;
const PLANTED = 'router_writes_no_lock_end';
const SEAL_PLANTED = 'input_lock_end_without_serial';
const REGISTRY = 'control@1';

interface Played { esc: Entry[]; escSerial: number | null; escUp: Entry[]; letGo: Entry[]; letGoSerial: number | null; entries: Entry[]; lock: LockState; steps: LogicStep[] }
function played(planted?: string): Played {
  const evidence = temp();
  const { document, programs } = lockPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), document);
  s.click(CENTRE, atStep(LOCK_STEP));
  s.key('KeyF', 'down', atStep(FIRE_STEP));
  const esc = s.key('Escape', 'down', atStep(ESC_STEP));
  const escUp = s.key('Escape', 'up', atStep(ESC_STEP + 0.5));
  const lock = s.lock(atStep(ESC_STEP + 1));
  const letGo = s.key('KeyF', 'up', atStep(LET_GO_STEP));
  const track = s.track(DOC(1), atStep(LET_GO_STEP + 10));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, planted ? { planted } : {}), `the pointer locked, fire held, Esc at step ${ESC_STEP}${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : 'holds `lock_end` on the look');
  presented(r[shown]!, 'the lock fixture');
  return {
    esc: appendedOf(r[esc]!, 'Esc'), escSerial: serialOf(r[esc]!), escUp: appendedOf(r[escUp]!, 'Esc let go'), letGo: appendedOf(r[letGo]!, 'fire let go'), letGoSerial: serialOf(r[letGo]!),
    entries: trackOf(r[track]!, 'the track').entries.filter((e) => e.control === 'moves'), lock: lockOf(r[lock]!, 'after Esc'), steps: logicOf(r[logic]!, 'the logic run'),
  };
}

function pauseFailures(steps: LogicStep[]): string[] {
  const paused = (k: number): number => valueAt(steps, k, 'paused', 'the logic run');
  const ticks = (k: number): number => valueAt(steps, k, 'ticks', 'the logic run');
  const failures: string[] = [];
  if (paused(ESC_STEP - 1) !== 0) failures.push(`the fixture logic is paused at step ${ESC_STEP - 1}, before Esc`);
  if (paused(ESC_STEP) !== 1 || ticks(STEPS - 1) !== ticks(ESC_STEP - 1)) failures.push(`the fixture logic is not paused from step ${ESC_STEP}, where Esc ended the lock: paused reads ${paused(ESC_STEP)} at step ${ESC_STEP} and it runs from tick ${ticks(ESC_STEP - 1)} at step ${ESC_STEP - 1} to tick ${ticks(STEPS - 1)} at step ${STEPS - 1}`);
  return failures;
}

function lockEndFailures(p: Played): string[] {
  const failures: string[] = [];
  const ends = p.esc.filter(isLockEnd);
  if (p.esc.length !== 1 || ends.length !== 1) failures.push(`Esc at step ${ESC_STEP} writes ${listed(p.esc)}, want one lock end {"lock_end":"esc"} and nothing else`);
  const end = ends[0];
  if (end) {
    if (end.t !== ESC_STEP * STEP) failures.push(`${named(end)} is stamped off Esc's own flick at step ${ESC_STEP}`);
    if (!yours(end) || end.serial !== p.escSerial) failures.push(`${named(end)} carries serial ${String(end.serial)} (writer ${end.writer}), want Esc's serial ${String(p.escSerial)}`);
  }
  for (const e of p.escUp) failures.push(`Esc let go writes ${named(e)}; Esc writes nothing but its lock end`);
  const release = p.lock.transcript.find((e) => e.event === 'release');
  if (p.lock.held || release?.cause !== 'esc') failures.push(`after Esc the pointer lock is ${p.lock.held ? 'still held' : 'released'} with the transcript ${show(p.lock.transcript)}, want a release with cause esc`);
  const want = ['fire\'s press at step 250', 'the lock end at step 300', 'fire\'s release at step 330'];
  const [press, lockEnd, letGo] = p.entries;
  if (p.entries.length !== 3 || !press || !isPress(press, FIRE) || press.t !== FIRE_STEP * STEP || !lockEnd || !isLockEnd(lockEnd) || !letGo || !isRelease(letGo, FIRE) || letGo.t !== LET_GO_STEP * STEP) {
    failures.push(`the track holds the entries ${listed(p.entries)}, want ${want.join(', ')} and nothing else for Esc`);
  }
  const released = p.letGo.filter((e) => isRelease(e, FIRE));
  if (released.length !== 1 || released[0]!.serial !== p.letGoSerial || !yours(released[0]!)) failures.push(`fire let go at step ${LET_GO_STEP}, with focus on the piece, writes ${listed(p.letGo)}, want fire's release with the key-up's serial ${String(p.letGoSerial)}`);
  const held = (k: number): number => valueAt(p.steps, k, 'held', 'the logic run', FIRE);
  if (held(ESC_STEP + 1) !== 1 || held(LET_GO_STEP - 1) !== 1 || held(LET_GO_STEP + 1) !== 0) failures.push(`the logic reads fire as held ${held(ESC_STEP + 1)} at step ${ESC_STEP + 1}, ${held(LET_GO_STEP - 1)} at step ${LET_GO_STEP - 1} and ${held(LET_GO_STEP + 1)} at step ${LET_GO_STEP + 1}, want 1, 1 and 0: fire is held through Esc and released at its own key-up`);
  return [...failures, ...pauseFailures(p.steps)];
}

describe(`${AC} Esc's end of the pointer lock as an entry`, () => {
  it(`${AC} with the pointer locked and fire held, Esc at step 300 writes one lock end with cause Esc carrying Esc's serial and nothing else, the fixture logic is paused from step 300, and fire releases at its own key-up at step 330`, () => {
    none(lockEndFailures(played()), 'Esc while the pointer is locked and fire is held');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a router that writes no lock end leaves the fixture running and fails, naming the step`, () => {
    const p = played(PLANTED);
    caught(pauseFailures(p.steps), new RegExp(`not paused from step ${ESC_STEP}`), `planted ${PLANTED}`);
    expect(p.entries.some(isLockEnd), `planted ${PLANTED} writes no lock end: the track holds ${listed(p.entries)}`).toBe(false);
  }, TIMEOUT);

  it(`${AC} planted ${SEAL_PLANTED}: a lock end stamped with no serial fails the control kit's input part, naming the entry`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
    const row = arr(reply!['registries'], 'registries').filter(isObject).find((o) => o['name'] === REGISTRY);
    const entry = arr(row?.['entries'], `${REGISTRY}.entries`).filter(isObject).find((e) => e['name'] === 'actions');
    const rules = (isObject(entry?.['kit']) && Array.isArray(entry['kit']['rules']) ? entry['kit']['rules'] : []).filter(isObject) as JsonObject[];
    expect(rules.some((x) => x['rule'] === 'input' && x['verdict'] === 'PASS'), `without the plant, ${REGISTRY}'s actions kind passes the kit's input part: ${show(entry?.['kit'], 600)}`).toBe(true);
    const refusal = sealRefusalOf(SEAL_PLANTED, `deep-show run --planted ${SEAL_PLANTED}`);
    expect(refusal.registry, `the refusal names the registry ${REGISTRY}: ${show(refusal.raw)}`).toBe(REGISTRY);
    expect(refusal.entries.some((e) => word('actions').test(e)), `the refusal names the kind actions: ${show(refusal.raw)}`).toBe(true);
    expect(refusal.rules, `the refusal names the kit part input: ${show(refusal.raw)}`).toContain('input');
    expect(word('lock_end').test(JSON.stringify(refusal.raw)), `the refusal names the entry, the lock end {"lock_end":"esc"} stamped with no serial: ${show(refusal.raw)}`).toBe(true);
  }, TIMEOUT);
});
