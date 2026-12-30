import { describe, it } from 'vitest';
import { CLOSE_INDEX, LOOK_CONTROL, NORTH_INDEX, P2_CENTRE, VIEW_CENTRE, lookDoc, plainDoc } from './fixtures.ts';
import {
  CARD_ASK, DOC, FLICKS, MS, OTHER_PID, P1, P2, Script, TIMEOUT, VSYNC, appendedOf, atStep, cardOf, criterion, heldText, isObject, lockOf, lookFailures,
  looksOn, named, none, presented, prebuildShow, runShow, same, scenario, show, trackOf, transcriptText, useTemp,
} from './helpers.ts';

const AC4 = criterion(`With the pointer locked, Esc releases it and writes no entry, though the current context binds Esc; a question card presenting releases it before the card's first frame, and the card arms as usual; focus moving to another panel releases it; after each release, motion writes no look entry until the next press; a synthetic press from another process, without a serial, doesn't lock; and a planted router that keeps the lock while the card shows fails, naming the card`);

prebuildShow();
const temp = useTemp();

const actionValue = (index: number) => ({ action: index, repeat: 0 });

describe(`${AC4}: the pointer lock's releases`, () => {
  it(`${AC4} Esc, focus moving to another panel and a synthetic press: Esc releases with no entry though play binds it, W writes north's index by name, and motion after each release writes no look entry until the next press`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(DOC(1), lookDoc(evidence));
    const other = s.present(DOC(2), plainDoc());
    const firstPress = s.click(VIEW_CENTRE, atStep(10));
    const lockedFirst = s.lock();
    const north = s.key('KeyW', 'w', atStep(12));
    s.motion([1, 0], atStep(14));
    const esc = s.key('Escape', 'Escape', atStep(20));
    const afterEsc = s.lock();
    s.motion([2, 0], atStep(22));
    s.motion([0, 3], atStep(23));
    const synthetic = s.click(VIEW_CENTRE, atStep(26), { source: 'synthetic', pid: OTHER_PID });
    const afterSynthetic = s.lock();
    s.motion([4, 0], atStep(28));
    s.click(VIEW_CENTRE, atStep(30));
    const lockedAgain = s.lock();
    s.motion([1, 0], atStep(32));
    s.click(P2_CENTRE, atStep(40), {}, 'p2');
    const afterFocus = s.lock();
    s.motion([5, 5], atStep(42));
    s.click(VIEW_CENTRE, atStep(50));
    s.motion([0, 1], atStep(52));
    const last = s.lock(atStep(58));
    const track = s.track(DOC(1), atStep(60));

    const replies = runShow(scenario(evidence, [{ doc: DOC(1), panel: 'p1' }, { doc: DOC(2), panel: 'p2' }], { p1: P1, p2: P2 }, s.calls), 'the release run');
    presented(replies[shown]!, 'the look piece');
    presented(replies[other]!, 'the other panel\'s document');

    const failures: string[] = [];
    const lockAt = (i: number, what: string) => lockOf(replies[i]!, what);
    const first = lockAt(lockedFirst, 'after the first press');
    if (!same(first.held, { panel: 'p1', control: LOOK_CONTROL })) failures.push(`a press in the view leaves the pointer ${heldText(first)}, want locked to ${LOOK_CONTROL} in p1 (transcript: ${transcriptText(first)})`);
    if (appendedOf(replies[firstPress]!, 'the locking press').length) failures.push(`the locking press writes ${appendedOf(replies[firstPress]!, 'the locking press').map(named).join('; ')}, want no entry`);

    const escAppended = appendedOf(replies[esc]!, 'the Esc press');
    if (escAppended.length) failures.push(`Esc while locked writes ${escAppended.map(named).join('; ')}, want no entry though the context play binds Esc to close (index ${CLOSE_INDEX})`);
    const esced = lockAt(afterEsc, 'after Esc');
    if (esced.held) failures.push(`after Esc the pointer is ${heldText(esced)}, want released (transcript: ${transcriptText(esced)})`);

    const synth = lockAt(afterSynthetic, 'after the synthetic press');
    if (synth.held) failures.push(`a synthetic press from pid ${OTHER_PID}, without a serial, leaves the pointer ${heldText(synth)}, want not locked`);
    if (appendedOf(replies[synthetic]!, 'the synthetic press').length) failures.push(`the synthetic press writes ${appendedOf(replies[synthetic]!, 'the synthetic press').map(named).join('; ')}, want no entry`);

    const again = lockAt(lockedAgain, 'after the second press');
    if (!same(again.held, { panel: 'p1', control: LOOK_CONTROL })) failures.push(`your next press in the view leaves the pointer ${heldText(again)}, want locked to ${LOOK_CONTROL} in p1`);
    const focused = lockAt(afterFocus, 'after the press in p2');
    if (focused.held) failures.push(`focus moving to p2 leaves the pointer ${heldText(focused)}, want released (transcript: ${transcriptText(focused)})`);

    const end = lockAt(last, 'at the end');
    const turns = end.transcript.filter((e) => e.panel === 'p1').map((e) => `${e.event} ${e.cause}`);
    const wantTurns = ['lock press', 'release esc', 'lock press', 'release focus', 'lock press'];
    if (!same(turns, wantTurns)) failures.push(`the lock transcript reads ${transcriptText(end)}, want ${wantTurns.join(', ')}`);
    const escAt = s.calls[esc]!['at'] as number;
    const escRelease = end.transcript.find((e) => e.event === 'release' && e.cause === 'esc');
    if (escRelease && escRelease.t > escAt) failures.push(`Esc's release is stamped at ${escRelease.t}, after Esc at ${escAt}`);

    const entries = trackOf(replies[track]!, 'the track').filter((e) => e.control === LOOK_CONTROL);
    const actions = entries.filter((e) => isObject(e.value) && 'action' in e.value);
    if (actions.length !== 1 || !same(actions[0]!.value, actionValue(NORTH_INDEX))) {
      failures.push(`the track holds the action entries ${actions.map(named).join('; ') || 'none'}, want one for W: north's index by name, ${show(actionValue(NORTH_INDEX))}, as north sorts after close though the document writes it first`);
    }
    const northAppended = appendedOf(replies[north]!, 'the W press').map((e) => e.value);
    if (northAppended.some((v) => !same(v, actionValue(NORTH_INDEX)))) failures.push(`the W press appends ${show(northAppended)}, want ${show(actionValue(NORTH_INDEX))}`);
    if (entries.some((e) => same(e.value, actionValue(CLOSE_INDEX)))) failures.push(`the track holds close's entry ${show(actionValue(CLOSE_INDEX))}, which Esc must never write while it releases the lock`);
    failures.push(...lookFailures(looksOn(entries, LOOK_CONTROL), [{ dx: 16, dy: 0, step: 14 }, { dx: 16, dy: 0, step: 32 }, { dx: 0, dy: 16, step: 52 }], 'look entries: only motion while locked writes one, never after Esc, the synthetic press or focus moving to p2'));
    none(failures, 'Esc, focus and a synthetic press each leave the pointer as the router says');
  }, TIMEOUT);

  it(`${AC4} a question card presenting releases the lock before the card's first frame and arms as usual, and motion after it writes no look entry, naming the card`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(DOC(3), lookDoc(evidence));
    s.click(VIEW_CENTRE, atStep(10));
    const locked = s.lock();
    s.motion([1, 0], atStep(12));
    const cardAt = atStep(30);
    const underCard = s.lock(cardAt + MS);
    s.motion([3, 0], atStep(40));
    s.motion([0, 2], atStep(41));
    const card = s.card(cardAt + FLICKS);
    const track = s.track(DOC(3), cardAt + FLICKS + MS);

    const replies = runShow(scenario(evidence, [{ doc: DOC(3), panel: 'p1' }], { p1: P1 }, s.calls, cardAt), 'the card run');
    presented(replies[shown]!, 'the look piece');
    const failures: string[] = [];
    const before = lockOf(replies[locked]!, 'before the card');
    if (!same(before.held, { panel: 'p1', control: LOOK_CONTROL })) failures.push(`a press in the view leaves the pointer ${heldText(before)}, want locked before the card ${CARD_ASK} presents`);

    const states = cardOf(replies[card]!, `the card ${CARD_ASK}`);
    const shownAt = states.states.find((x) => x.state === 'presented')?.at;
    const armedAt = states.states.find((x) => x.state === 'armed')?.at;
    if (shownAt === undefined) failures.push(`the card ${CARD_ASK} never presents: ${show(states)}`);
    if (shownAt !== undefined && (armedAt === undefined || armedAt - shownAt < FLICKS / 2 || armedAt - shownAt > FLICKS / 2 + VSYNC)) {
      failures.push(`the card ${CARD_ASK}, presented at ${shownAt}, arms at ${String(armedAt)}, want the first vsync 0.5 s after its first frame, as usual: ${show(states)}`);
    }

    const under = lockOf(replies[underCard]!, `under the card ${CARD_ASK}`);
    if (under.held) failures.push(`the question card ${CARD_ASK} presents while the pointer stays ${heldText(under)}, want released at once (transcript: ${transcriptText(under)})`);
    const release = under.transcript.find((e) => e.event === 'release');
    if (!release) failures.push(`the lock transcript under the card ${CARD_ASK} holds no release: ${transcriptText(under)}`);
    if (release && release.cause !== 'card') failures.push(`the lock under the card ${CARD_ASK} is released by ${release.cause}, want card`);
    if (release && shownAt !== undefined && release.t > shownAt) failures.push(`the lock is released at ${release.t}, after the card ${CARD_ASK}'s first frame at ${shownAt}`);

    const entries = trackOf(replies[track]!, 'the track').filter((e) => e.control === LOOK_CONTROL);
    failures.push(...lookFailures(looksOn(entries, LOOK_CONTROL), [{ dx: 16, dy: 0, step: 12 }], `look entries: motion after the card ${CARD_ASK} released the lock writes none`));
    none(failures, `the question card ${CARD_ASK} releases the pointer lock`);
  }, TIMEOUT);
});
