import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, atStep, caught, criterion, isPress, isRelease, listed, logicOf, named, none, prebuild, presented, putEvidence, runShow, same, scenario,
  trackOf, useTemp, valueAt, valuesAt, yours, type Entry, type LogicStep,
} from './helpers.ts';
import { MODE_FROM, NORTH, TAG, UP, contextPiece } from './fixtures.ts';

const CRITERION = "An actions control with contexts walk (W: north) and menu (W: up), picked by a logic array mode: W pressed at step 100 with mode 0, mode set to 1 at step 150 and W let go at step 200 writes north's release at step 200, never up's; a planted control that resolves the release in the current context writes up's release and fails, naming the entry";
const AC = criterion(2, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const PRESS_STEP = 100;
const RELEASE_STEP = 200;
const STEPS = 260;
const PLANTED = 'actions_releases_in_current_context';

interface Played { entries: Entry[]; steps: LogicStep[] }
function played(planted?: string): Played {
  const evidence = temp();
  const { document, programs } = contextPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), document);
  s.key('KeyW', 'down', atStep(PRESS_STEP));
  s.key('KeyW', 'up', atStep(RELEASE_STEP));
  const track = s.track(DOC(1), atStep(RELEASE_STEP + 10));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, planted ? { planted } : {}), `W held from step ${PRESS_STEP} to ${RELEASE_STEP} across a context change${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, 'the contexts fixture');
  return { entries: trackOf(r[track]!, 'the track').entries.filter((e) => e.control === 'moves'), steps: logicOf(r[logic]!, 'the logic run') };
}

function contextFailures({ entries, steps }: Played): string[] {
  const failures: string[] = [];
  const mode = [valueAt(steps, MODE_FROM - 1, 'mode', 'the logic run'), valueAt(steps, MODE_FROM, 'mode', 'the logic run')];
  if (!same(mode, [0, 1])) failures.push(`the fixture's logic holds mode ${mode[0]} at step ${MODE_FROM - 1} and ${mode[1]} at step ${MODE_FROM}, want 0 then 1`);
  for (const e of entries.filter((x) => isRelease(x, UP))) failures.push(`${named(e)} is up's release (index ${UP}): the W let go at step ${RELEASE_STEP} in context menu releases north, the action its press recorded, never up`);
  if (entries.length !== 2) failures.push(`the track holds ${entries.length} entries of moves (${listed(entries)}), want north's press at step ${PRESS_STEP} and north's release at step ${RELEASE_STEP}`);
  const [press, release] = entries;
  if (press && (!isPress(press, NORTH) || press.t !== PRESS_STEP * STEP)) failures.push(`the first entry is ${named(press)}, want north's press (index ${NORTH}) at step ${PRESS_STEP}`);
  if (release && (!isRelease(release, NORTH) || release.t !== RELEASE_STEP * STEP)) failures.push(`the second entry is ${named(release)}, want north's release {"release":${NORTH}} at step ${RELEASE_STEP}`);
  for (const e of entries) if (!yours(e)) failures.push(`${named(e)} is not yours with a gesture serial (writer ${e.writer}, serial ${String(e.serial)})`);
  const held = (k: number, action: number): number => valuesAt(steps, k, 'held', 'the logic run')[action]!;
  if (held(PRESS_STEP + 1, NORTH) !== 1 || held(RELEASE_STEP - 1, NORTH) !== 1) failures.push(`the logic reads north as held ${held(PRESS_STEP + 1, NORTH)} at step ${PRESS_STEP + 1} and ${held(RELEASE_STEP - 1, NORTH)} at step ${RELEASE_STEP - 1}, want 1 through the hold`);
  if (held(RELEASE_STEP + 1, NORTH) !== 0) failures.push(`the logic reads north as still held at step ${RELEASE_STEP + 1}, after its release at step ${RELEASE_STEP}`);
  const upHeld = steps.filter((s) => (s.arrays['rules.held'] ?? [])[UP] === 1).map((s) => s.step);
  if (upHeld.length) failures.push(`the logic reads up as held at steps ${upHeld[0]} to ${upHeld[upHeld.length - 1]}; no press of up was written`);
  const reads = [RELEASE_STEP, RELEASE_STEP + 1].map((k) => valuesAt(steps, k, 'read', 'the logic run'));
  if (!reads.some((w) => same(w, [TAG.release, NORTH, 0, 0]))) failures.push(`steps ${RELEASE_STEP} and ${RELEASE_STEP + 1} read [${reads.map((w) => w.join(', ')).join('] and [')}], want north's release [3, ${NORTH}, 0, 0] at one of them`);
  return failures;
}

describe(`${AC} a release across a context change`, () => {
  it(`${AC} W pressed at step 100 with mode 0, mode set to 1 at step 150 and W let go at step 200 writes north's release at step 200, never up's`, () => {
    none(contextFailures(played()), 'the release across the context change');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a control that resolves the release in the current context writes up's release and fails, naming the entry`, () => {
    const p = played(PLANTED);
    expect(p.entries.some((e) => isRelease(e, UP)), `planted ${PLANTED} writes up's release: the track holds ${listed(p.entries)}`).toBe(true);
    caught(contextFailures(p), new RegExp(`the entry \\{control: moves, step ${RELEASE_STEP}, value \\{"release":${UP}\\}\\} is up's release`), `planted ${PLANTED}`);
  }, TIMEOUT);
});
