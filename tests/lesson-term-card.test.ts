import { expect, it } from 'vitest';
import {
  CARD, CONTROL, TIMEOUT, entryOf, evalAt, lesson, onPiece, replaced, secs, textsOf, track, useFolders, useShow,
} from './acceptance/687/helpers.ts';

const bin = useShow();
const folder = useFolders();

it('the equation opens only the tapped term, then clears its card for the prediction', () => {
  const inputs = track();
  const tap = entryOf(inputs, CONTROL.term, 'h');
  const terms = ['m', 'g', 'h'];
  const replies = onPiece(bin(), folder(), lesson(), [
    evalAt(tap.t - secs(0.25), { texts: true, track: inputs }),
    ...terms.map(term => evalAt(tap.t + secs(1), { texts: true, track: replaced(inputs, tap, term) })),
    evalAt(secs(10), { texts: true, track: inputs }),
  ], 'term selection');
  expect(replies.map((reply, i) => {
    const shown = textsOf(reply, String(i));
    return terms.filter(term => shown[CARD(term)]);
  })).toEqual([[], ['m'], ['g'], ['h'], []]);
}, TIMEOUT);
