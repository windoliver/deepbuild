import { describe, expect, it } from 'vitest';
import {
  AC, ANGLE, COVER, CONTROL, DOC, FLICKS, POPUP, TIMEOUT, brief, clone, driversOf, entryOf, evalAt, failsNaming, isObject, lesson, none, obj, onPiece, secs, sorted, str,
  track, useFolders, useShow, valuesOf, verdictOn, type JsonObject,
} from './helpers.ts';

const ID = AC[2];
const bin = useShow();
const folder = useFolders();
const RATE = 30;
const OPEN = secs(1.2);
const LATER = secs(1);
const samples = (from: number): number[] => Array.from({ length: Math.round((OPEN / FLICKS) * RATE) + 1 }, (_, i) => from + Math.round((i * FLICKS) / RATE));
const heights = POPUP.map((id) => `items/${id}/at/pos/1`);
const audit = (n: number): JsonObject => ({ kind: 'geometry.audit', scope: 'scene', tolerance: { sunk: 0.0001, touch: 0.0001, land: 0.0001 }, sweeps: { [COVER]: n }, support: { floating: [...POPUP] } });

function keyedByTime(piece: JsonObject, id: string, from: number): JsonObject {
  const p = clone(piece);
  const drivers = obj(p['drivers'], 'drivers');
  for (const [k, d] of Object.entries(drivers)) if (isObject(d) && d['target'] === `items/${id}/at/pos/1`) delete drivers[k];
  const channels = isObject(p['channels']) ? p['channels'] : (p['channels'] = {});
  (channels as JsonObject)[`${id}-rises`] = { target: `items/${id}/at/pos/1`, type: 'f32', keys: { k0: { t: `${from / FLICKS}s`, value: 0, interp: 'linear' }, k1: { t: `${(from + OPEN) / FLICKS}s`, value: 0.3, interp: 'linear' } } };
  return p;
}

function riseFailures(piece: JsonObject, what: string): string[] {
  const list = track();
  const next = entryOf(list, CONTROL.next);
  const late = sorted(list.map((e) => (e === next.raw ? { ...e, t: next.t + LATER } : e)));
  const times = samples(next.t);
  const r = onPiece(bin(), folder(), piece, [
    ...times.map((t) => evalAt(t, { paths: [ANGLE, ...heights], track: list })),
    ...times.map((t) => evalAt(t + LATER, { paths: [ANGLE, ...heights], track: late })),
  ], what);
  const failures: string[] = [];
  times.forEach((t, i) => {
    const on = valuesOf(r[i], `${what} at ${t}`);
    const later = valuesOf(r[times.length + i], `${what}, the cover opened 1 s later, at ${t + LATER}`);
    const want = (180 * i) / (times.length - 1);
    if (Math.abs(Number(on[ANGLE]) - want) > 1e-6) failures.push(`${what}: the cover's angle ${i}/${RATE} s after next is ${String(on[ANGLE])}°, not ${want}°`);
    for (const [k, id] of POPUP.entries()) {
      const p = heights[k]!;
      if (typeof on[p] !== 'number') failures.push(`${what}: ${id}'s height is not evaluated: ${brief(on[p])}`);
      else if (Math.abs(Number(on[p]) - Number(later[p])) > 1e-9) failures.push(`${what}: ${id}'s height at the cover's ${want.toFixed(1)}° is ${String(on[p])}, but ${String(later[p])} when the cover opens 1 s later`);
    }
  });
  return failures;
}

describe(`${ID} the cover opens 0° to 180° over 1.2 s and every pop-up item rises by its driver of the cover's angle, through nothing`, () => {
  it(`${ID} at 30 samples a second the cover goes 0° to 180° over 1.2 s, and each pop-up item's height follows the cover's angle wherever the press lands`, () => {
    const piece = lesson();
    const drivers = driversOf(piece);
    for (const id of POPUP) {
      const d = drivers.find((x) => x.target === `items/${id}/at/pos/1`);
      expect(d, `${id}'s height is a driver's target`).toBeDefined();
      expect(d!.vars, `${id}'s driver reads the cover's angle (${ANGLE})`).toContain(ANGLE);
    }
    none(riseFailures(piece, 'the lesson'), 'every pop-up item follows the cover');
  }, TIMEOUT);

  it(`${ID} the geometry audit on true shapes at every 1/30 s of the cover's opening finds no item through the page or another`, () => {
    const piece = lesson();
    const [j] = verdictOn(bin(), folder(), { [DOC]: piece }, audit(Math.round((OPEN / FLICKS) * RATE) + 1), 'the opening audited');
    expect(j!.result, `the geometry audit passes: ${brief(j!.row, 1500)}`).toBe('PASS');
  }, TIMEOUT);

  it(`${ID} a planted item keyed by time instead of the cover's angle fails, naming it`, () => {
    const piece = lesson();
    const id = str(POPUP[0], 'the first pop-up item');
    failsNaming(riseFailures(keyedByTime(piece, id, entryOf(track(), CONTROL.next).t), `the planted ${id} keyed by time`), [id], `the planted ${id} keyed by time`);
  }, TIMEOUT);
});
