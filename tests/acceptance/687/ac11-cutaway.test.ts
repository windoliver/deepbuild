import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, CUT, DOC, TIMEOUT, arr, brief, clone, entries, entryOf, evalAt, isObject, lesson, num, obj, onPiece, secs, str, track, useFolders, useShow, v3, valuesOf, verdictOn,
  type JsonObject, type V3,
} from './helpers.ts';

const ID = AC[11];
const bin = useShow();
const folder = useFolders();
const CELL = 'battery-cell-1';
const AUDIT: JsonObject = { kind: 'geometry.audit', scope: 'scene', tolerance: { sunk: 0.0001, touch: 0.0001, land: 0.0001 } };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
function screenOf(camera: JsonObject, rect: number[], p: V3): [number, number] {
  const position = v3(camera['position'], 'scope camera.position');
  const forward = unit(sub(v3(camera['target'], 'scope camera.target'), position));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const d = sub(p, position);
  const [x, y, z] = [dot(d, right), dot(d, up), dot(d, forward)];
  const [w, h] = [rect[2]!, rect[3]!];
  const fov = num(camera['fov'], 'scope camera.fov');
  const s = Math.max(w, h) / 2 / Math.tan((fov * Math.PI) / 360) / z;
  return [rect[0]! + w / 2 + x * s, rect[1]! + h / 2 - y * s];
}
function withoutCut(piece: JsonObject): JsonObject {
  const p = clone(piece);
  delete obj(p['items'], 'items')[CUT];
  return p;
}

describe(`${ID} the battery's close-up opens a document cutaway onto its cells`, () => {
  it(`${ID} the cutaway is a document-class cutaway@1 cutting the battery once its close-up settles, and the geometry audit reads the same with it and without it`, () => {
    const piece = lesson();
    const cut = obj(obj(piece['items'], 'items')[CUT], `the cutaway ${CUT}`);
    expect(cut['kind'], `${CUT} is a cutaway@1`).toBe('cutaway@1');
    expect(obj(cut['params'], `${CUT}.params`)['class'], `${CUT} is of class document`).toBe('document');
    const list = track();
    const tap = entryOf(list, CONTROL.tap, 'battery');
    const [before, open] = onPiece(bin(), folder(), piece, [evalAt(tap.t - secs(0.1), { paths: [`items/${CUT}/visible`], track: list }), evalAt(tap.t + secs(1.5), { paths: [`items/${CUT}/visible`], track: list })], 'the battery close-up');
    expect(valuesOf(before, 'before the battery tap')[`items/${CUT}/visible`], 'the cutaway is shut before the battery\'s tap').toBe(false);
    expect(valuesOf(open, 'the battery close-up')[`items/${CUT}/visible`], 'the cutaway is open in the battery\'s close-up').toBe(true);
    const [withCut, plain] = verdictOn(bin(), folder(), { [DOC]: piece, '01JB0687D00000000000000002': withoutCut(piece) }, AUDIT, 'the audit with and without the cutaway');
    expect(withCut!.result, `the audit passes with the cutaway: ${brief(withCut!.row, 1200)}`).toBe('PASS');
    expect(JSON.stringify(withCut!.issues), 'the cutaway leaves the audit\'s findings unchanged').toBe(JSON.stringify(plain!.issues));
  }, TIMEOUT);

  it(`${ID} a tap on a battery cell in the open cutaway appends a tap on the battery by its stable ID`, () => {
    const piece = lesson();
    const list = track();
    const tap = entryOf(list, CONTROL.tap, 'battery');
    const played: JsonObject[] = entries(list).filter((e) => e.t <= tap.t).map((e) => ({ call: 'input', panel: 'p1', at: e.t, event: { type: 'control', control: e.control, value: e.value } }));
    const settled = tap.t + secs(1.5);
    const r = onPiece(bin(), folder(), piece, [...played, { call: 'eval', doc: DOC, t: settled, paths: [`items/${CELL}/at/pos`], at: settled }, { call: 'scope', panel: 'p1' }], 'the battery opened');
    const cell = v3(valuesOf(r[played.length], 'the cell')[`items/${CELL}/at/pos`], `${CELL}'s position`);
    const state = obj(r[played.length + 1]!['state'], 'the scope: state');
    const at = screenOf(obj(state['camera'], 'the scope: camera'), arr(state['rect'], 'the scope: rect').map((x) => num(x, 'rect')), cell);
    const clicked = onPiece(bin(), folder(), piece, [...played, { call: 'input', panel: 'p1', at: settled, event: { type: 'down', pos: at } }, { call: 'input', panel: 'p1', event: { type: 'up', pos: at } }], 'a tap on the cell');
    const appended = [...clicked.slice(played.length)].flatMap((x) => (Array.isArray(x['appended']) ? x['appended'] : [])).filter(isObject);
    expect(appended.map((e) => [str(e['control'], 'control'), e['value']]), `the tap on ${CELL} at ${brief(at)} appends one tap on the battery`).toEqual([[CONTROL.tap, 'battery']]);
  }, TIMEOUT);
});
