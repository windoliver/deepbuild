import { describe, expect, it } from 'vitest';
import {
  CARD, CARD_DOC, CARD_PANEL, CLOSE_BUTTON, CLOSE_CONTROL, PLAIN_DOC, PLAIN_PANEL, TIMEOUT, brief, focusOf, key, pixelsApart,
  present, presented, room, runShow, scope, storeLampPhoto, useDeepShow, useFolders, view, viewImage, type JsonObject,
} from './helpers.ts';

const deepShow = useDeepShow();
const folder = useFolders();
const MAX_TABS = 4;
const namesCloseButton = (focus: unknown): boolean => focus === CLOSE_CONTROL || focus === CLOSE_BUTTON;

function tabsToCloseButton(): number {
  const evidence = folder();
  const calls: JsonObject[] = [present(CARD_DOC, room('card-room', storeLampPhoto(evidence))), scope()];
  for (let k = 0; k < MAX_TABS; k++) calls.push(key('Tab'), scope());
  const r = runShow(deepShow(), evidence, calls, 'Tab through the card room');
  presented(r[0]!, 'the card room');
  const foci = Array.from({ length: MAX_TABS }, (_, k) => focusOf(r[3 + 2 * k]!, `the scope after Tab ${k + 1}`));
  const k = foci.findIndex(namesCloseButton);
  expect(k, `Tab puts the scope's focus on the close button (${CLOSE_CONTROL} or ${CLOSE_BUTTON}) within ${MAX_TABS} presses; the focus after each: ${brief(foci)}`).toBeGreaterThanOrEqual(0);
  return k + 1;
}

describe('AC5 #506.f7b7c9cf a card over 3D closes from the keyboard', () => {
  it("AC5 #506.f7b7c9cf the card's close button is reached by Tab and closes the card on Enter", () => {
    const tabs = tabsToCloseButton();
    const evidence = folder();
    const calls: JsonObject[] = [present(CARD_DOC, room('card-room', storeLampPhoto(evidence))), present(PLAIN_DOC, room('plain-room', null))];
    for (let k = 0; k < tabs; k++) calls.push(key('Tab'));
    calls.push(scope(), view(CARD_PANEL), key('Enter'), view(CARD_PANEL), view(PLAIN_PANEL));
    const r = runShow(deepShow(), evidence, calls, 'Tab to the close button, then Enter');
    presented(r[0]!, 'the card room');
    presented(r[1]!, 'the room without the card');
    const at = 2 + tabs;
    expect(namesCloseButton(focusOf(r[at]!, `the scope after ${tabs} Tabs`)), `after ${tabs} Tabs the scope's focus is on the close button: ${brief(r[at])}`).toBe(true);
    const before = viewImage(evidence, r[at + 1]!, 'the card room before Enter');
    const after = viewImage(evidence, r[at + 3]!, 'the card room after Enter');
    const plain = viewImage(evidence, r[at + 4]!, 'the room without the card');
    const shown = pixelsApart(before, plain, 1);
    expect(shown.count, `before Enter the card draws over at least half its ${CARD.frame.join(' × ')} px; pixels apart from the room without it: ${shown.count}`).toBeGreaterThanOrEqual((CARD.frame[0] * CARD.frame[1]) / 2);
    const left = pixelsApart(after, plain, 1);
    expect(left.count, `after Enter on the close button the view equals the room without the card within one code value; ${left.count} pixels differ, first ${brief(left.first)}; Enter's reply: ${brief(r[at + 2], 800)}`).toBe(0);
  }, TIMEOUT * 2);
});
