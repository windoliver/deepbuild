import { describe, expect, it } from 'vitest';
import {
  DOC, P1, P2, STEP, Script, TIMEOUT, appendedOf, atStep, caught, criterion, isPress, isRelease, listed, logicOf, named, none, prebuild, presented, putEvidence, runShow,
  scenario, serialOf, trackOf, useTemp, valueAt, yours, type Entry, type LogicStep,
} from './helpers.ts';
import { FIRE, focusPiece } from './fixtures.ts';

const CRITERION = "With fire held, focus moves to another panel at step 300 and fire is let go there at step 320: nothing is written while the piece lacks focus, and the click that brings focus back at step 400 writes fire's release first and then its own entries, all at step 400 with the click's serial; a planted router that writes the release at step 320, from a key-up the piece never received, fails, naming the entry, and one that drops it leaves fire held after step 400 and fails, naming the action";
const AC = criterion(4, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const IN_PIECE: [number, number] = [240, 120];
const ELSEWHERE: [number, number] = [P2[0] + 100, 100];
const FIRST_CLICK = 200;
const FIRE_STEP = 250;
const AWAY_STEP = 300;
const LET_GO_STEP = 320;
const BACK_STEP = 400;
const STEPS = 460;
const EARLY = 'router_releases_at_key_up';
const DROPS = 'router_drops_unfocused_release';

interface Played { letGo: Entry[]; back: Entry[]; backSerial: number | null; entries: Entry[]; steps: LogicStep[] }
function played(planted?: string): Played {
  const evidence = temp();
  const { document, programs } = focusPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), document);
  s.click(IN_PIECE, atStep(FIRST_CLICK));
  s.key('KeyF', 'down', atStep(FIRE_STEP));
  s.click(ELSEWHERE, atStep(AWAY_STEP), 'p2');
  const letGo = s.key('KeyF', 'up', atStep(LET_GO_STEP), 'p2');
  const back = s.click(IN_PIECE, atStep(BACK_STEP));
  const track = s.track(DOC(1), atStep(BACK_STEP + 10));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, { panels: { p1: P1, p2: P2 }, ...(planted ? { planted } : {}) }), `fire held while focus moves to the panel p2${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, 'the focus fixture');
  return {
    letGo: appendedOf(r[letGo]!, 'fire let go in the panel p2'), back: appendedOf(r[back]!, 'the click that brings focus back'), backSerial: serialOf(r[back]!),
    entries: trackOf(r[track]!, 'the track').entries, steps: logicOf(r[logic]!, 'the logic run'),
  };
}

function focusFailures(p: Played): string[] {
  const failures: string[] = [];
  const away = p.entries.filter((e) => e.step >= AWAY_STEP && e.step < BACK_STEP);
  for (const e of [...p.letGo, ...away]) failures.push(`while the piece lacks focus, from step ${AWAY_STEP} to ${BACK_STEP}, the track gets ${named(e)}; the key-up at step ${LET_GO_STEP} reached no piece`);
  const [first] = p.back;
  const own = p.back.filter((e) => !isRelease(e, FIRE));
  if (!first || !isRelease(first, FIRE)) failures.push(`the click that brings focus back at step ${BACK_STEP} writes ${listed(p.back)}, want fire's release {"release":${FIRE}} first`);
  if (own.length === 0) failures.push(`the click at step ${BACK_STEP} writes no entries of its own after fire's release: ${listed(p.back)}`);
  for (const e of p.back) {
    if (Math.floor(e.step) !== BACK_STEP) failures.push(`${named(e)}, written by the click, is not at step ${BACK_STEP}`);
    if (!yours(e) || e.serial !== p.backSerial) failures.push(`${named(e)}, written by the click, carries serial ${String(e.serial)} (writer ${e.writer}), want the click's serial ${String(p.backSerial)}`);
  }
  const fire = p.entries.filter((e) => e.control === 'moves');
  if (fire.length !== 2 || !isPress(fire[0]!, FIRE) || fire[0]!.t !== FIRE_STEP * STEP || !isRelease(fire[1]!, FIRE) || Math.floor(fire[1]!.step) !== BACK_STEP) failures.push(`the track holds the entries of moves ${listed(fire)}, want fire's press at step ${FIRE_STEP} and its release at step ${BACK_STEP}`);
  const held = (k: number): number => valueAt(p.steps, k, 'held', 'the logic run', FIRE);
  if (held(FIRE_STEP + 1) !== 1 || held(BACK_STEP - 1) !== 1) failures.push(`the logic reads fire as held ${held(FIRE_STEP + 1)} at step ${FIRE_STEP + 1} and ${held(BACK_STEP - 1)} at step ${BACK_STEP - 1}, want 1: until your next input in the piece the action reads as held`);
  if (held(BACK_STEP + 1) !== 0 || held(STEPS - 1) !== 0) failures.push(`the action fire is still held after step ${BACK_STEP}: the logic reads it as held ${held(BACK_STEP + 1)} at step ${BACK_STEP + 1} and ${held(STEPS - 1)} at step ${STEPS - 1}`);
  return failures;
}

describe(`${AC} a key let go while the piece lacks focus`, () => {
  it(`${AC} nothing is written while the piece lacks focus, and the click that brings focus back at step 400 writes fire's release first and then its own entries, all at step 400 with the click's serial`, () => {
    none(focusFailures(played()), 'fire let go in another panel');
  }, TIMEOUT);

  it(`${AC} planted ${EARLY}: a router that writes the release at step 320, from a key-up the piece never received, fails, naming the entry`, () => {
    caught(focusFailures(played(EARLY)), new RegExp(`gets the entry \\{control: moves, step ${LET_GO_STEP}, value \\{"release":${FIRE}\\}\\}`), `planted ${EARLY}`);
  }, TIMEOUT);

  it(`${AC} planted ${DROPS}: a router that drops the release leaves fire held after step 400 and fails, naming the action`, () => {
    const p = played(DROPS);
    caught(focusFailures(p), new RegExp(`the action fire is still held after step ${BACK_STEP}`), `planted ${DROPS}`);
    expect(p.entries.some((e) => isRelease(e, FIRE)), `planted ${DROPS} writes no release of fire: ${listed(p.entries)}`).toBe(false);
  }, TIMEOUT);
});
