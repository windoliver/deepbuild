import { describe, expect, it } from 'vitest';
import {
  AC, IN_DROP, JAR, JOULES, STORES, TIMEOUT, evalAt, isObject, lesson, markerTime, obj, onPiece, str, track, useFolders, useShow, valuesOf,
} from './helpers.ts';

const ID = AC[7];
const bin = useShow();
const folder = useFolders();
const BRIEF_STORES = ['kinetic', 'gravitational', 'elastic', 'thermal', 'chemical', 'magnetic', 'electrostatic', 'nuclear'];

describe(`${ID} the eight jars hold the brief's eight stores, and the five not in the drop read 0 J`, () => {
  it(`${ID} each jar names one of the brief's stores, all eight once, and elastic, chemical, magnetic, electrostatic and nuclear read 0 J at every 1/10 s of stages 3 and 4`, () => {
    const piece = lesson();
    const items = obj(piece['items'], 'items');
    const named = STORES.map((s) => {
      const jar = items[JAR(s)];
      expect(isObject(jar), `the jar ${JAR(s)} is an item`).toBe(true);
      return str(obj(obj(jar, JAR(s))['params'], `${JAR(s)}.params`)['store'], `${JAR(s)}.params.store`);
    });
    expect([...named].sort(), 'the jars hold the brief\'s eight stores, one each').toEqual([...BRIEF_STORES].sort());
    const [from, to] = [markerTime(piece, 'stage-3'), markerTime(piece, 'stage-5')];
    const list = track();
    const times = Array.from({ length: Math.floor((to - from) / 70_560_000) }, (_, i) => from + i * 70_560_000);
    const others = STORES.filter((s) => !IN_DROP.includes(s));
    const r = onPiece(bin(), folder(), piece, times.map((t) => evalAt(t, { paths: others.map(JOULES), track: list })), 'stages 3 and 4');
    const failures = times.flatMap((t, i) => {
      const v = valuesOf(r[i], `the jars at ${t}`);
      return others.filter((s) => v[JOULES(s)] !== 0).map((s) => `at ${t} flicks the ${s} jar reads ${String(v[JOULES(s)])} J, not 0`);
    });
    expect(failures, 'the five stores not in the drop').toEqual([]);
  }, TIMEOUT);
});
