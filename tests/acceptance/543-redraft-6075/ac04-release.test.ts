import { describe, expect, test } from 'vitest';
import { indexByName, LOOK_ACTIONS, lookDoc, otherDoc } from './fixtures.ts';
import {
  actionEntry, actionsOn, appendedOf, arr, atStep, CARD_ASK, criterion, DOC, heldText, isObject, lockOf, logicOf, looksOn, lookIs, MS,
  named, none, numbersAt, P1, P2, prebuild, presented, releases, runShow, same, scenario, Script, show, STEP, TIMEOUT, trackOf,
  transcriptText, useTemp, VIEW_CENTRE, type Entry, type JsonObject,
} from './helpers.ts';

const AC4 = criterion(4, 'With the pointer locked, Esc releases it and writes no entry, though the current context binds Esc; a question card presenting releases it before the card\'s first frame, and the card arms as usual; focus moving to another panel releases it; after each release, motion writes no look entry until the next press; a synthetic press from another process, without a serial, doesn\'t lock; and a planted router that keeps the lock while the card shows fails, naming the card');

const temp = useTemp();
prebuild('deep-show');

const CLOSE = indexByName(LOOK_ACTIONS, 'close');
const NORTH = indexByName(LOOK_ACTIONS, 'north');
const at = (k: number, ms = 1): number => atStep(k) + ms * MS;
const within = (e: Entry, k: number): boolean => e.step >= k && e.step <= k + 1;

describe(AC4, () => {
  test(`${AC4} Esc releases the lock and writes no entry though play binds Esc to close (index ${CLOSE} by name), focus moving to p2 releases it, a synthetic press doesn't lock, and motion writes no look entry until the next press`, () => {
    expect([CLOSE, NORTH], 'by name, close is action 0 and north action 1, though the document writes north first').toEqual([0, 1]);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(DOC(1), lookDoc(evidence));
    const shownOther = s.present(DOC(2), otherDoc());
    s.click(VIEW_CENTRE, at(10));
    const locked = s.lock(at(10, 3));
    s.motion([5, 5], at(12));
    s.motion([2, 0], at(14));
    const esc = s.key('Escape', 'Escape', at(20));
    const afterEsc = s.lock(at(20, 3));
    s.motion([3, 0], at(22));
    const escUnlocked = s.key('Escape', 'Escape', at(30));
    const w = s.key('KeyW', 'w', at(40));
    s.click(VIEW_CENTRE, at(50));
    s.motion([5, 5], at(52));
    s.motion([1, 0], at(54));
    s.click([160, 120], at(60), {}, 'p2');
    const afterFocus = s.lock(at(60, 3));
    s.motion([3, 0], at(62));
    s.click(VIEW_CENTRE, at(70), { source: 'synthetic' });
    const afterSynthetic = s.lock(at(70, 3));
    s.motion([3, 0], at(72));
    s.click(VIEW_CENTRE, at(80));
    s.motion([5, 5], at(82));
    s.motion([0.5, 0], at(84));
    const track = s.track(DOC(1), at(100));
    const logic = s.logic(DOC(1), 100, at(100, 2));
    const replies = runShow(scenario(evidence, [{ doc: DOC(1) }, { doc: DOC(2), panel: 'p2' }], s.calls, { panels: { p1: P1, p2: P2 } }), 'the look piece');
    presented(replies[shown]!, 'the look piece');
    presented(replies[shownOther]!, 'the document in p2');

    const failures: string[] = [];
    const first = lockOf(replies[locked]!, 'after the press');
    if (first.held?.control !== 'moves') failures.push(`a press in the view locks the pointer to moves; ${heldText(first)}`);
    const esced = lockOf(replies[afterEsc]!, 'after Esc');
    if (esced.held !== null) failures.push(`Esc releases the lock; after it the pointer is ${heldText(esced)}`);
    if (!releases(esced).some((e) => e.cause === 'esc' && e.t <= s.atOf(esc))) failures.push(`the transcript holds a release by esc no later than Esc's flick: ${transcriptText(esced)}`);
    const onEsc = appendedOf(replies[esc]!, 'the locked Esc').filter((e) => e.control === 'moves');
    if (onEsc.length) failures.push(`Esc while locked writes no entry, yet it wrote ${onEsc.map(named).join('; ')}`);
    const onUnlocked = actionsOn(appendedOf(replies[escUnlocked]!, 'the unlocked Esc'), 'moves');
    if (onUnlocked.length !== 1 || !same(onUnlocked[0]!.value, actionEntry(CLOSE))) failures.push(`play binds Esc: unlocked, Esc writes close's index by name, ${CLOSE}; it wrote ${onUnlocked.map(named).join('; ') || 'none'}`);
    const onW = actionsOn(appendedOf(replies[w]!, 'the W press'), 'moves');
    if (onW.length !== 1 || !same(onW[0]!.value, actionEntry(NORTH))) failures.push(`W writes north's index by name, ${NORTH}; it wrote ${onW.map(named).join('; ') || 'none'}`);
    const focused = lockOf(replies[afterFocus]!, 'after focus moved to p2');
    if (focused.held !== null) failures.push(`focus moving to p2 releases the lock; ${heldText(focused)}`);
    if (!releases(focused).some((e) => e.cause === 'focus')) failures.push(`the transcript holds a release by focus: ${transcriptText(focused)}`);
    const synthetic = lockOf(replies[afterSynthetic]!, 'after the synthetic press');
    if (synthetic.held !== null) failures.push(`a synthetic press doesn't lock; ${heldText(synthetic)}`);
    if (synthetic.transcript.some((e) => e.event === 'lock' && e.t >= s.atOf(afterFocus))) failures.push(`the synthetic press puts no lock in the transcript: ${transcriptText(synthetic)}`);

    const held = trackOf(replies[track]!, 'the track');
    const looks = looksOn(held, 'moves');
    const wantLooks: [number, { dx: number; dy: number }][] = [[14, { dx: 32, dy: 0 }], [54, { dx: 16, dy: 0 }], [84, { dx: 8, dy: 0 }]];
    if (looks.length !== wantLooks.length || !wantLooks.every(([k, l], i) => lookIs(looks[i], l) && within(looks[i]!, k))) {
      failures.push(`motion writes look entries only while locked, after each lock's first motion: want (32, 0) at step 14, (16, 0) at step 54 and (8, 0) at step 84, got ${looks.map(named).join('; ') || 'none'}`);
    }
    const acts = actionsOn(held, 'moves');
    const wantActs: [number, JsonObject][] = [[30, actionEntry(CLOSE)], [40, actionEntry(NORTH)]];
    if (acts.length !== wantActs.length || !wantActs.every(([k, v], i) => acts[i] !== undefined && same(acts[i]!.value, v) && within(acts[i]!, k))) {
      failures.push(`the only action entries are the unlocked Esc's close (${CLOSE}) at step 30 and W's north (${NORTH}) at step 40, by name; got ${acts.map(named).join('; ') || 'none'}`);
    }
    const steps = logicOf(replies[logic]!, 'the logic run');
    const reads = (k: number, index: number): boolean => [k, k + 1, k + 2].some((j) => same(numbersAt(steps, j, 'first'), [0, index, 0, 0]) && (numbersAt(steps, j, 'count')?.[0] ?? 0) >= 1);
    if (!reads(30, CLOSE)) failures.push(`rules reads the unlocked Esc as tag 0, action ${CLOSE} (close), by step 32: ${[30, 31, 32].map((j) => show(numbersAt(steps, j, 'first'))).join(', ')}`);
    if (!reads(40, NORTH)) failures.push(`rules reads W as tag 0, action ${NORTH} (north), by step 42: ${[40, 41, 42].map((j) => show(numbersAt(steps, j, 'first'))).join(', ')}`);
    none(failures, 'Esc, focus and a synthetic press each leave the pointer unlocked, and only a press locks it again');
  }, TIMEOUT);

  test(`${AC4} the question card ${CARD_ASK} presenting releases the lock before its first frame, arms as usual, and motion under it writes no look entry`, () => {
    const evidence = temp();
    const cardAt = atStep(30);
    const s = new Script();
    const shown = s.present(DOC(1), lookDoc(evidence));
    s.click(VIEW_CENTRE, at(10));
    s.motion([5, 5], at(12));
    s.motion([2, 0], at(14));
    const underCard = s.lock(at(30, 3));
    s.motion([3, 0], at(34));
    s.motion([1, 1], at(36));
    const card = s.call({ call: 'card' }, at(50));
    const track = s.track(DOC(1), at(60));
    const replies = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, { cardAt }), 'the look piece under a question card');
    presented(replies[shown]!, 'the look piece');

    const failures: string[] = [];
    const reply = replies[card]!;
    const c = isObject(reply['card']) ? reply['card'] : reply;
    const states = arr(c['states'], `the card call's card.states (${show(reply, 800)})`).filter(isObject).map((x) => ({ state: String(x['state']), at: Number(x['at']) }));
    const shownAt = states.find((x) => x.state === 'presented')?.at;
    const armedAt = states.find((x) => x.state === 'armed')?.at;
    if (shownAt === undefined || armedAt === undefined || armedAt < shownAt) failures.push(`the question card ${CARD_ASK} presents and then arms as usual: ${show(states)}`);
    const lock = lockOf(replies[underCard]!, 'under the card');
    if (lock.held !== null) failures.push(`the question card ${CARD_ASK} releases the lock; while it shows the pointer is ${heldText(lock)}`);
    const byCard = releases(lock).find((e) => e.cause === 'card');
    if (!byCard) failures.push(`the question card ${CARD_ASK} puts a release by card in the transcript: ${transcriptText(lock)}`);
    else if (shownAt !== undefined && byCard.t > shownAt) failures.push(`the question card ${CARD_ASK} releases the lock at step ${(byCard.t / STEP).toFixed(2)}, after its first frame at step ${(shownAt / STEP).toFixed(2)}`);
    const looks = looksOn(trackOf(replies[track]!, 'the track'), 'moves');
    if (looks.length !== 1 || !lookIs(looks[0], { dx: 32, dy: 0 }) || !within(looks[0]!, 14)) {
      failures.push(`under the question card ${CARD_ASK} motion writes no look entry; want only (32, 0) at step 14 from before it, got ${looks.map(named).join('; ') || 'none'}`);
    }
    none(failures, `the question card ${CARD_ASK} releases the lock`);
  }, TIMEOUT);
});
