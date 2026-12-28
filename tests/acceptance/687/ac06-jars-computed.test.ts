import { describe, expect, it } from 'vitest';
import {
  AC, BODY, DOC, G, HONEST, JAR, JOULES, LABEL, M, SHELF, STORES, TIMEOUT, WORLD, clone, evalAt, failsNaming, isObject, lesson, none, num, numberShown, obj, onPiece,
  passedFailures, secs, textsOf, track, typed, useFolders, useShow, valuesOf, verdictOn, type JsonObject, type Store,
} from './helpers.ts';

const ID = AC[6];
const bin = useShow();
const folder = useFolders();
const FILL = (s: Store): string => `items/${JAR(s)}/params/fill`;
const END = secs(120);

function raised(piece: JsonObject, by: number): JsonObject {
  const p = clone(piece);
  const bodies = obj(obj(obj(p['worlds'], 'worlds')[WORLD], `worlds.${WORLD}`)['bodies'], 'bodies');
  for (const id of [SHELF, BODY]) {
    const pose = obj(obj(bodies[id], `bodies.${id}`)['pose'], `bodies.${id}.pose`);
    const pos = pose['pos'] as number[];
    pose['pos'] = [pos[0]!, num(pos[1], `${id}'s height`) + by, pos[2]!];
  }
  return p;
}
function animated(piece: JsonObject): JsonObject {
  const p = clone(piece);
  const world = obj(obj(p['worlds'], 'worlds')[WORLD], `worlds.${WORLD}`);
  const bodies = obj(world['bodies'], 'bodies');
  const start = (obj(obj(bodies[BODY], `bodies.${BODY}`)['pose'], 'pose')['pos'] as number[]).slice();
  delete bodies[BODY];
  const outputs = obj(world['outputs'], 'outputs');
  for (const [k, o] of Object.entries(outputs)) if (isObject(o) && o['from'] === BODY) delete outputs[k];
  const channels = isObject(p['channels']) ? p['channels'] : (p['channels'] = {});
  (channels as JsonObject)['book-falls'] = { target: `items/${BODY}/at/pos/1`, type: 'f32', keys: { k0: { t: '0s', value: start[1]!, interp: 'linear' }, k1: { t: '0.55s', value: start[1]! - 1.5, interp: 'linear' } } };
  return p;
}
function atRest(piece: JsonObject, what: string): { values: JsonObject; texts: Record<string, string> } {
  const [r] = onPiece(bin(), folder(), piece, [evalAt(END, { paths: STORES.flatMap((s) => [JOULES(s), FILL(s)]), texts: true, track: track() })], what);
  return { values: valuesOf(r, `${what} at rest`), texts: textsOf(r, `${what} at rest`) };
}

describe(`${ID} every jar's label and fill are computed from the world's outputs`, () => {
  it(`${ID} each jar's label shows its joules and its fill follows them, and raising the shelf and book 0.5 m raises the thermal jar to m g 2 m`, () => {
    const piece = lesson();
    const [low, high] = [atRest(piece, 'the lesson'), atRest(raised(piece, 0.5), 'the lesson raised 0.5 m')];
    for (const s of STORES) {
      const shown = numberShown(low.texts[LABEL(s)]);
      expect(shown, `${LABEL(s)} shows one number: "${String(low.texts[LABEL(s)])}"`).not.toBeNull();
      expect(Math.abs(shown! - num(low.values[JOULES(s)], JOULES(s))), `${LABEL(s)} shows ${JOULES(s)} to its precision`).toBeLessThan(0.006);
    }
    expect(Math.abs(num(high.values[JOULES('thermal')], 'thermal') - M * G * 2), 'raised 0.5 m, the thermal jar reads m g 2 m').toBeLessThan(0.01);
    expect(Math.abs(numberShown(high.texts[LABEL('thermal')])! - M * G * 2), 'raised 0.5 m, the thermal label shows it').toBeLessThan(0.006);
    const [a, b] = [num(low.values[FILL('thermal')], 'the thermal fill'), num(high.values[FILL('thermal')], 'the raised thermal fill')];
    expect(b, `the thermal jar's fill follows its joules: ${a} at 1.5 m, ${b} at 2 m`).toBeGreaterThan(a);
  }, TIMEOUT);

  it(`${ID} honest numbers passes the lesson, and fails a thermal label typed as "11.8 J" and a fall keyed as an animation, naming each`, () => {
    const piece = lesson();
    const [good, label, fall] = verdictOn(bin(), folder(), { [DOC]: piece, '01JB0687D00000000000000002': typed(piece, LABEL('thermal'), '11.8 J'), '01JB0687D00000000000000003': animated(piece) }, HONEST, 'the lesson and two twins');
    none(passedFailures(good!, 'the lesson'), 'honest numbers passes the lesson');
    failsNaming([...passedFailures(label!, 'the typed label'), JSON.stringify(label!.issues)], [LABEL('thermal')], 'the thermal label typed as "11.8 J"');
    failsNaming([...passedFailures(fall!, 'the animated fall'), JSON.stringify(fall!.issues)], [/jar-|label-|data\//], 'the fall keyed as an animation');
  }, TIMEOUT);
});
