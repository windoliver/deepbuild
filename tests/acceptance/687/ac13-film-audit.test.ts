import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, DOC, FILM_AUDIT, TIMEOUT, clone, lesson, none, obj, passedFailures, useFolders, useShow, verdictOn, type JsonObject,
} from './helpers.ts';

const ID = AC[13];
const bin = useShow();
const folder = useFolders();

function inNight(piece: JsonObject): JsonObject {
  const p = clone(piece);
  const look = obj(obj(p['controls'], 'controls')[CONTROL.look], `controls.${CONTROL.look}`);
  expect(look['class'], `the ${CONTROL.look} control is a view-class choice`).toBe('view');
  look['default'] = 'night';
  return p;
}

describe(`${ID} every caption and card passes the film audit in both looks`, () => {
  it(`${ID} the film audit's readable-text and reading-hold checks pass the lesson in Paper and in Night`, () => {
    const piece = lesson();
    const [paper, night] = verdictOn(bin(), folder(), { [DOC]: piece, '01JB0687D00000000000000002': inNight(piece) }, FILM_AUDIT, 'the film audit in both looks');
    none([...passedFailures(paper!, 'in Paper'), ...passedFailures(night!, 'in Night')], 'the film audit in both looks');
  }, TIMEOUT);
});
