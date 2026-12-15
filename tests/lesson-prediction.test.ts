import { expect, it } from 'vitest';
import {
  TIMEOUT, arr, evalAt, lesson, obj, onPiece, secs, str, textsOf, track, useFolders, useShow,
} from './acceptance/687/helpers.ts';

const bin = useShow();
const folder = useFolders();

it('the waiting page offers the same three explanations as the picker and clears them for the drop', () => {
  const book = lesson();
  const predict = obj(obj(book['variants'], 'variants')['predict'], 'prediction');
  const labels = arr(predict['options'], 'choices').map(option => str(obj(option, 'choice')['label'], 'label'));
  const inputs = track();
  const [waiting, falling] = onPiece(bin(), folder(), book, [
    evalAt(secs(10), { texts: true, track: inputs.filter(e => e['control'] !== 'predict') }),
    evalAt(secs(12.5), { texts: true, track: inputs }),
  ], 'prediction and drop');
  const page = Object.values(textsOf(waiting, 'waiting for a choice')).join(' ');
  const drop = Object.values(textsOf(falling, 'dropping the book')).join(' ');
  expect(labels).toHaveLength(3);
  for (const label of labels) {
    expect(page).toContain(label);
    expect(drop).not.toContain(label);
  }
  expect(page).toMatch(/used up/i);
  expect(page).toMatch(/book, page and air/i);
  expect(page).toMatch(/gravitational/i);
}, TIMEOUT);

it('the prediction appears with the measurements and clears when the object tour starts', () => {
  const inputs = track();
  const [proof, tour] = onPiece(bin(), folder(), lesson(), [
    evalAt(secs(19), { texts: true, track: inputs }),
    evalAt(secs(27), { texts: true, track: inputs }),
  ], 'from the answer to the tour');
  expect(textsOf(proof, 'the answer')['prove-pick']).toMatch(/thermal/i);
  const exploring = textsOf(tour, 'the object tour');
  expect(exploring['caption']).toMatch(/tap each object/i);
  expect(exploring['prove-pick']).toBeUndefined();
}, TIMEOUT);
