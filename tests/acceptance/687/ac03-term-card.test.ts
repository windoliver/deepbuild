import { describe, expect, it } from 'vitest';
import {
  AC, CARD, CONTROL, DOC, HONEST, SHELF, TERM, TIMEOUT, WORLD, clone, entryOf, evalAt, failsNaming, isObject, lesson, num, numberShown, obj, onPiece, passedFailures, none,
  textsOf, track, typed, useFolders, useShow, verdictOn, type JsonObject,
} from './helpers.ts';

const ID = AC[3];
const bin = useShow();
const folder = useFolders();

function raised(piece: JsonObject, by: number): JsonObject {
  const p = clone(piece);
  const shelf = obj(obj(obj(obj(p['worlds'], 'worlds')[WORLD], `worlds.${WORLD}`)['bodies'], 'bodies')[SHELF], `worlds.${WORLD}.bodies.${SHELF}`);
  const pose = obj(shelf['pose'], `the shelf's pose`);
  const pos = pose['pos'] as number[];
  pose['pos'] = [pos[0]!, num(pos[1], "the shelf's height") + by, pos[2]!];
  return p;
}
function cardShown(piece: JsonObject, what: string): string {
  const list = track();
  const tap = entryOf(list, CONTROL.term, 'h');
  const [r] = onPiece(bin(), folder(), piece, [evalAt(tap.t + 705_600_000, { texts: true, track: list })], what);
  const texts = textsOf(r, `${what}, 1 s after the tap on h`);
  expect(Object.keys(texts), `${what}: the h card is drawn 1 s after the tap on h`).toContain(CARD('h'));
  return texts[CARD('h')]!;
}

describe(`${ID} the h term's card reads 1.5 m from the shelf's height in the world`, () => {
  it(`${ID} tapping h opens its card reading 1.5 m, each term keeps its own ID, and raising the shelf 0.5 m makes it read 2 m`, () => {
    const piece = lesson();
    const items = obj(piece['items'], 'items');
    for (const t of ['m', 'g', 'h']) expect(isObject(items[TERM(t)]), `the equation's term ${t} is the item ${TERM(t)}, its ID from the typeset source`).toBe(true);
    const shown = cardShown(piece, 'the lesson');
    expect(numberShown(shown), `the h card reads 1.5: "${shown}"`).toBe(1.5);
    expect(/\bm\b/.test(shown), `the h card names metres: "${shown}"`).toBe(true);
    expect(numberShown(cardShown(raised(piece, 0.5), 'the lesson with the shelf 0.5 m higher')), 'the h card follows the shelf in the world').toBe(2);
  }, TIMEOUT);

  it(`${ID} honest numbers passes the lesson, and a planted card typed as "1.5 m" fails, naming the item`, () => {
    const piece = lesson();
    const [good, bad] = verdictOn(bin(), folder(), { [DOC]: piece, '01JB0687D00000000000000002': typed(piece, CARD('h'), '1.5 m') }, HONEST, 'the lesson and its typed twin');
    none(passedFailures(good!, 'the lesson'), 'honest numbers passes the lesson');
    failsNaming(passedFailures(bad!, 'the typed card').concat(JSON.stringify(bad!.issues)), [CARD('h')], 'the card typed as "1.5 m"');
    expect(bad!.result, 'honest numbers fails the typed card').toBe('FAIL');
  }, TIMEOUT);
});
