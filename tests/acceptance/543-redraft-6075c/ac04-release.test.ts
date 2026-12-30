import { describe, expect, it } from 'vitest';
import { actionIndex, lookDoc, plainDoc } from './fixtures.ts';
import {
  AC4, CARD_ASK, DOC, P1, P2, STEP, TIMEOUT, VIEW_CENTRE, Script, appendedOf, atSeconds, atStep, cardStatesOf, entryFailures, heldText,
  lockOf, named, none, prebuildShow, presented, runShow, scenario, show, trackOf, transcriptText, useTemp,
} from './helpers.ts';

const T0 = atSeconds(1);
const S0 = T0 / STEP;
const SPIKE: [number, number] = [37, -23];

prebuildShow();
const temp = useTemp();

describe('#543 AC4: what releases the pointer lock', () => {
  it(`${AC4} Esc and a press in another panel each release the lock at once, Esc writes no entry though play binds it, and motion writes no look until the next press`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(DOC(1), lookDoc(evidence));
    const other = s.present(DOC(2), plainDoc());
    s.click(VIEW_CENTRE, T0);
    s.motion(SPIKE, T0 + atStep(2));
    s.motion([1, 0], T0 + atStep(2) + 1);
    const locked = s.lock();
    const esc = s.key('Escape', 'Escape', T0 + atStep(10));
    const afterEsc = s.lock();
    s.motion([3, 2], T0 + atStep(12));
    s.motion([3, 2], T0 + atStep(13));
    const north = s.key('KeyW', 'w', T0 + atStep(20));
    s.click(VIEW_CENTRE, T0 + atStep(30));
    s.motion(SPIKE, T0 + atStep(32));
    s.motion([0.5, 0], T0 + atStep(32) + 1);
    const relocked = s.lock();
    const away = s.click([P2[2] / 2, P2[3] / 2], T0 + atStep(40), {}, 'p2');
    const afterFocus = s.lock();
    s.motion([2, 2], T0 + atStep(42));
    s.motion([2, 2], T0 + atStep(43));
    const track = s.track(DOC(1), T0 + atStep(60));
    const r = runShow(scenario(evidence, [{ doc: DOC(1), panel: 'p1' }, { doc: DOC(2), panel: 'p2' }], s.calls, { panels: { p1: P1, p2: P2 } }), 'Esc and focus');
    presented(r[shown]!, 'the look piece');
    presented(r[other]!, 'the plain document in p2');

    const first = lockOf(r[locked]!, 'after the press');
    expect(first.held, `a press in the view locks the pointer to moves: ${heldText(first)}; transcript ${transcriptText(first)}`).toEqual({ panel: 'p1', control: 'moves' });

    const escAppended = appendedOf(r[esc]!, 'Esc while locked');
    expect(escAppended.map(named), 'Esc while the pointer is locked writes no entry, though play binds Escape to close').toEqual([]);
    const released = lockOf(r[afterEsc]!, 'after Esc');
    const escRelease = released.transcript.at(-1);
    expect(released.held, `Esc releases the lock: ${heldText(released)}; transcript ${transcriptText(released)}`).toBeNull();
    expect([escRelease?.event, escRelease?.cause], `the last turn is Esc's release: ${transcriptText(released)}`).toEqual(['release', 'esc']);
    expect(escRelease!.t, `Esc's release is at once, at Esc's flick ${s.atOf(esc)}: ${transcriptText(released)}`).toBeLessThanOrEqual(s.atOf(esc));

    const northAppended = appendedOf(r[north]!, 'W after the release');
    expect(northAppended.map((e) => show(e.value, 200)), `W after the release writes north's index by name, ${actionIndex('north')}, not its place as written`).toEqual([show({ action: actionIndex('north'), repeat: 0 })]);

    const again = lockOf(r[relocked]!, 'after the second press');
    expect(again.held, `the next press locks again: ${heldText(again)}; transcript ${transcriptText(again)}`).toEqual({ panel: 'p1', control: 'moves' });
    const moved = lockOf(r[afterFocus]!, 'after the press in p2');
    const focusRelease = moved.transcript.at(-1);
    expect(moved.held, `focus moving to p2 releases the lock: ${heldText(moved)}; transcript ${transcriptText(moved)}`).toBeNull();
    expect([focusRelease?.event, focusRelease?.cause, focusRelease?.panel], `the last turn is the focus release in p1: ${transcriptText(moved)}`).toEqual(['release', 'focus', 'p1']);
    expect(focusRelease!.t, `the focus release is at once, at the press's flick ${s.atOf(away)}: ${transcriptText(moved)}`).toBeLessThanOrEqual(s.atOf(away));

    const entries = trackOf(r[track]!, 'the track').entries.filter((e) => e.control === 'moves');
    none(entryFailures(entries, [
      { look: { dx: 16, dy: 0 }, step: S0 + 2 },
      { action: actionIndex('north'), step: S0 + 20 },
      { look: { dx: 8, dy: 0 }, step: S0 + 32 },
    ], 'moves on the track'), 'the track holds the two looks and W, and nothing from Esc or from motion after a release');
  }, TIMEOUT);

  it(`${AC4} a question card presenting releases the lock before its first frame and arms as usual, and a synthetic press without a serial never locks`, () => {
    const evidence = temp();
    const cardAt = T0 + atStep(30);
    const s = new Script();
    const shown = s.present(DOC(1), lookDoc(evidence));
    s.click(VIEW_CENTRE, T0, { source: 'synthetic' });
    s.motion(SPIKE, T0 + atStep(2));
    s.motion([2, 0], T0 + atStep(3));
    const afterSynthetic = s.lock();
    s.click(VIEW_CENTRE, T0 + atStep(10));
    s.motion(SPIKE, T0 + atStep(12));
    s.motion([0.5, 0], T0 + atStep(12) + 1);
    const locked = s.lock();
    s.motion([1, 1], T0 + atStep(31));
    const underCard = s.lock();
    s.motion([1, 1], T0 + atStep(33));
    const card = s.card(cardAt + atSeconds(2));
    const track = s.track(DOC(1), cardAt + atSeconds(2) + atStep(2));
    const r = runShow(scenario(evidence, [{ doc: DOC(1), panel: 'p1' }], s.calls, { panels: { p1: P1 }, cardAt }), 'card and synthetic');
    presented(r[shown]!, 'the look piece');

    const synthetic = lockOf(r[afterSynthetic]!, 'after the synthetic press');
    expect(synthetic.held, `a synthetic press without a serial doesn't lock: ${heldText(synthetic)}; transcript ${transcriptText(synthetic)}`).toBeNull();
    expect(synthetic.transcript.filter((e) => e.event === 'lock').length, `no lock is taken for the synthetic press: ${transcriptText(synthetic)}`).toBe(0);
    const real = lockOf(r[locked]!, 'after your press');
    expect(real.held, `your press locks: ${heldText(real)}; transcript ${transcriptText(real)}`).toEqual({ panel: 'p1', control: 'moves' });

    const shownCard = cardStatesOf(r[card]!, 'the card');
    const firstFrame = shownCard.states.find((x) => x.state === 'presented');
    expect(firstFrame, `the question card ${CARD_ASK} presents: ${show(shownCard.states)}`).toBeDefined();
    const under = lockOf(r[underCard]!, 'with the card up');
    expect(under.held, `the question card ${CARD_ASK} presenting at step ${(firstFrame!.at / STEP).toFixed(2)} releases the lock: ${heldText(under)}; transcript ${transcriptText(under)}`).toBeNull();
    const cardRelease = under.transcript.at(-1);
    expect([cardRelease?.event, cardRelease?.cause], `the last turn is the card's release: ${transcriptText(under)}`).toEqual(['release', 'card']);
    expect(cardRelease!.t, `the card's release comes no later than its first frame at ${firstFrame!.at}: ${transcriptText(under)}`).toBeLessThanOrEqual(firstFrame!.at);
    const armed = shownCard.states.find((x) => x.state === 'armed' && x.at > firstFrame!.at);
    expect(armed, `the card arms as usual after it presents: ${show(shownCard.states)}`).toBeDefined();
    expect(shownCard.answer, 'the card stays unanswered').toBeNull();

    const entries = trackOf(r[track]!, 'the track').entries.filter((e) => e.control === 'moves');
    none(entryFailures(entries, [{ look: { dx: 8, dy: 0 }, step: S0 + 12 }], 'moves on the track'), 'the track holds only the look while your lock held, nothing after the synthetic press or the card');
  }, TIMEOUT);
});
