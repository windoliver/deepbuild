import { join } from 'node:path';
import { describe, it } from 'vitest';
import { DOC, isFirstPressOf, isReleaseOf, isRepeatOf, listed, none, prebuildShow, useTemp, type Entry, type JsonObject } from '../5516/helpers.ts';
import { WALK, foldProgram, heldPiece } from '../5516/fixtures.ts';
import { exportBundle, useWeb, type Page } from '../5516/web.ts';

prebuildShow();
const temp = useTemp();
const web = useWeb();

const KEY_DOWN_AT = 8;
const BLURRED_AT = 20;
const PRESSED_AGAIN_AT = 26;
const LAST = 40;

function repeatingWalkPiece(): JsonObject {
  const program = foldProgram();
  const piece = heldPiece(program);
  const moves = (piece['controls'] as JsonObject)['moves'] as JsonObject;
  (moves['actions'] as JsonObject)['walk'] = { keys: ['KeyW'], release: true, key_repeat: { delay: 9 / 60, rate: 10 } };
  return piece;
}

async function openWithoutPads(n: number, what: string): Promise<Page> {
  const out = join(temp(), 'bundle');
  exportBundle(temp(), DOC(n), repeatingWalkPiece(), [foldProgram()], [], out, what);
  const page = await web.open(out, what);
  await page.start([], 60);
  await page.runTo(2, 'before the click on the view');
  await page.clickView();
  await page.runTo(KEY_DOWN_AT, 'before W goes down');
  await page.key('KeyW', 'w', 87, 'keyDown');
  return page;
}

const repeatsOf = (entries: Entry[], action: number): Entry[] => entries.filter((e) => isRepeatOf(e, action));

describe('keys held on the web player with no gamepad connected', () => {
  it('a held key repeats its action at its own steps while held, with no pad polled', async () => {
    const page = await openWithoutPads(11, 'the repeating-walk fixture with no pads');
    await page.runTo(LAST, 'with W still held');
    const { entries } = await page.probe(`step ${LAST}`);
    const repeats = repeatsOf(entries, WALK);
    const steps = repeats.map((e) => e.step);
    none(steps.join() === '17,23,29,35' ? [] : [`walk's repeats while W is held from step ${KEY_DOWN_AT} land at steps [${steps.join(', ')}]; want 17, 23, 29 and 35`], `the track holds ${listed(entries)}`);
  });

  it('a key held when the view loses focus is released then, and pressing it again presses afresh', async () => {
    const page = await openWithoutPads(12, 'the repeating-walk fixture losing focus');
    await page.runTo(BLURRED_AT, 'before the view loses focus');
    await page.evaluate(`(() => { const a = document.activeElement; (a?.shadowRoot?.activeElement ?? a)?.blur(); })()`);
    await page.runTo(PRESSED_AGAIN_AT - 2, 'before the click back on the view');
    await page.clickView();
    await page.runTo(PRESSED_AGAIN_AT, 'before W goes down again');
    await page.key('KeyW', 'w', 87, 'keyDown');
    await page.runTo(LAST, 'with W held again');
    const { entries } = await page.probe(`step ${LAST}`);
    const releases = entries.filter((e) => isReleaseOf(e, WALK));
    const presses = entries.filter((e) => isFirstPressOf(e, WALK));
    const failures: string[] = [];
    if (releases.length !== 1 || releases[0]!.step !== BLURRED_AT) failures.push(`walk is released at ${listed(releases)}; want one release at step ${BLURRED_AT}, when the view lost focus`);
    if (presses.map((e) => e.step).join() !== `${KEY_DOWN_AT},${PRESSED_AGAIN_AT}`) failures.push(`walk is pressed at ${listed(presses)}; want presses at steps ${KEY_DOWN_AT} and ${PRESSED_AGAIN_AT}`);
    if (repeatsOf(entries, WALK).some((e) => e.step > BLURRED_AT && e.step < PRESSED_AGAIN_AT)) failures.push(`walk repeats between losing focus at ${BLURRED_AT} and the new press at ${PRESSED_AGAIN_AT}`);
    none(failures, `the track holds ${listed(entries)}`);
  });
});
