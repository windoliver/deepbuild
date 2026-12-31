import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, none, prebuild } from './helpers.ts';
import { RATES, endedFailures, hashFailures, playDragEndedByYou, playDragLeft } from './play.ts';

const C6 = criterion('#301.67b17996', `The window losing activation gives the same, with its own cause`);

prebuild();

describe(C6, () => {
  it(`${C6}: a drag's entry says ended "focus" as the window leaves and "card" under the card, with one hash a cause at three frame rates, and says nothing when your release or Esc ends it`, () => {
    const underWindow = RATES.map((fps) => playDragLeft('window', fps));
    const underCard = RATES.map((fps) => playDragLeft('card', fps));
    none([
      ...underWindow.flatMap((run) => endedFailures(run, 'focus')),
      ...underCard.flatMap((run) => endedFailures(run, 'card')),
      ...hashFailures(underWindow, underCard),
    ], 'the drags that input left');
    none([...endedFailures(playDragEndedByYou('release'), undefined), ...endedFailures(playDragEndedByYou('Esc'), undefined)], 'the drags you ended');
    caught(endedFailures(playDragLeft('window', 60, 'drag_names_card_as_window_leaves'), 'focus'), /the entry says ended "card", not ended "focus": the entry \{control: gain, /, 'drag_names_card_as_window_leaves');
  }, TIMEOUT);
});
