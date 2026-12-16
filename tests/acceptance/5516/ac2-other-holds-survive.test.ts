import { join } from 'node:path';
import { describe, it } from 'vitest';
import { DOC, criterion, isFirstPressOf, isReleaseOf, isStickOf, listed, none, prebuildShow, useTemp, type Entry } from './helpers.ts';
import { EAST, GUARD, LOST_AT, PAD_1_ID, PAD_2_ID, PRESSED_AT, WALK, foldProgram, heldPiece, heldThenLost } from './fixtures.ts';
import { exportBundle, useWeb, type Slot } from './web.ts';

const CRITERION = 'Keep pad 1 holding a separate action and a keyboard key holding a third. Both survive the removal of pad 0 until their own releases. Removing an already neutral pad adds no entry.';
const AC = criterion(2, CRITERION);

prebuildShow();
const temp = useTemp();
const web = useWeb();

const CLICKED_AT = 2;
const KEY_DOWN_AT = 8;
const GUARD_LET_GO_AT = 50;
const KEY_UP_AT = 54;
const NEUTRAL_AGAIN_AT = 12;
const NEUTRAL_LOST_AT = 40;
const LAST = 70;

const padOneHoldingEast = (): Slot => [
  { step: 0, plug: PAD_1_ID },
  { step: PRESSED_AT, buttons: { [EAST]: 1 } },
  { step: GUARD_LET_GO_AT, buttons: { [EAST]: 0 } },
];
const padTwoNeutralThenLost = (): Slot => [
  { step: 0, plug: PAD_2_ID },
  { step: PRESSED_AT, axes: { 2: 0.5 } },
  { step: NEUTRAL_AGAIN_AT, axes: { 2: 0 } },
  { step: NEUTRAL_LOST_AT, gone: true },
];

function survivalFailures(entries: Entry[]): string[] {
  const failures: string[] = [];
  const releases = (action: number): Entry[] => entries.filter((e) => isReleaseOf(e, action));
  if (!entries.some((e) => isFirstPressOf(e, GUARD) && e.step < LOST_AT)) failures.push(`pad 1's east writes no press of guard before step ${LOST_AT}`);
  if (releases(GUARD).length !== 1 || releases(GUARD)[0]!.step !== GUARD_LET_GO_AT) failures.push(`guard, held on pad 1 until it lets east go at step ${GUARD_LET_GO_AT}, is released at ${listed(releases(GUARD))}; want one release at step ${GUARD_LET_GO_AT}`);
  if (!entries.some((e) => isFirstPressOf(e, WALK) && e.step < LOST_AT)) failures.push(`the W key held from step ${KEY_DOWN_AT} writes no press of walk before step ${LOST_AT}`);
  if (releases(WALK).length !== 1 || releases(WALK)[0]!.step < KEY_UP_AT) failures.push(`walk, held on W until its key-up after step ${KEY_UP_AT}, is released at ${listed(releases(WALK))}; want one release at or after step ${KEY_UP_AT}`);
  if (!entries.some((e) => isStickOf(e, 'right') && e.step < NEUTRAL_LOST_AT)) failures.push(`pad 2's right stick, tilted at step ${PRESSED_AT} and centred at step ${NEUTRAL_AGAIN_AT}, writes no entry before it is lost`);
  const atNeutralLoss = entries.filter((e) => e.step === NEUTRAL_LOST_AT);
  if (atNeutralLoss.length) failures.push(`removing pad 2, already neutral, at step ${NEUTRAL_LOST_AT} writes ${listed(atNeutralLoss)}; want nothing`);
  return failures;
}

describe(`${AC} what other devices hold when pad 0 goes missing`, () => {
  it(`${AC} pad 1's guard and the W key's walk stay held through pad 0's loss at step 30 until their own releases, and removing an already neutral pad 2 writes nothing`, async () => {
    const out = join(temp(), 'bundle');
    const program = foldProgram();
    exportBundle(temp(), DOC(2), heldPiece(program), [program], [], out, 'the held-actions fixture');
    const page = await web.open(out, 'the held-actions fixture with three pads and a key');
    await page.start([heldThenLost(), padOneHoldingEast(), padTwoNeutralThenLost()], 60);
    await page.runTo(CLICKED_AT, 'before the click on the view');
    await page.clickView();
    await page.runTo(KEY_DOWN_AT, 'before W goes down');
    await page.key('KeyW', 'w', 87, 'keyDown');
    await page.runTo(KEY_UP_AT, 'before W goes up');
    await page.key('KeyW', 'w', 87, 'keyUp');
    await page.runTo(LAST, 'after every release');
    const played = await page.probe(`step ${LAST}`);
    none(survivalFailures(played.entries), `pad 0 lost at step ${LOST_AT} beside pad 1, the W key and a neutral pad 2; the track holds ${listed(played.entries)}`);
  });
});
