import { describe, it } from 'vitest';
import { FITTED_SHOT, MAPPING, cameraFitted, flatPage, orthographic, plainView, shifted, shotFramed, type Through } from './fixtures.ts';
import { AC, none, presented, shown, useBin, useDir, type JsonObject } from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();
function notPresented(what: string, document: JsonObject): string[] {
  const { outcome, errors, reply } = presented(show(), dir(), document);
  return outcome === 'presented' && errors.length === 0 ? [] : [`${what} is ${outcome}, not presented: ${shown(reply)}`];
}
function notRefused(what: string, document: JsonObject, names: readonly RegExp[]): string[] {
  const { outcome, errors, reply } = presented(show(), dir(), document);
  return [
    ...(outcome === 'refused' ? [] : [`${what} is ${outcome}, not refused`]),
    ...(errors.some((e) => names.every((name) => name.test(e.said))) ? [] : [`${what} raises no error naming ${names.join(' and ')}: ${shown(reply)}`]),
  ];
}
const mappedOnly = (what: string, scene: (through: Through) => JsonObject, ...names: RegExp[]): string[] =>
  [...notPresented(`${what}, its lens flat`, scene({})), ...notRefused(`${what} through a mapped lens`, scene({ mapping: MAPPING }), names)];

describe(`${AC[7]} what a mapped lens is refused with, before any frame draws`, () => {
  it(`${AC[7]} a shot's frame and a camera's fit are refused through a mapped lens, naming the shot and the field, and presented through the flat one`, () => {
    none([...mappedOnly('a shot that frames its ball', shotFramed, new RegExp(FITTED_SHOT)), ...mappedOnly('a camera that fits its ball', cameraFitted, /fit/)], 'the framing solves');
  });

  it(`${AC[7]} a mapped lens on an orthographic camera, beside a shift and in a 2D document is refused, naming the field, and the perspective camera takes it`, () => {
    none([
      ...notPresented('a perspective camera with a stereographic lens', plainView({ mapping: MAPPING })), ...mappedOnly('an orthographic camera', orthographic, /mapping|projection/),
      ...mappedOnly('a shifted camera', shifted, /mapping|shift/), ...mappedOnly('a 2D page', flatPage, /lens/),
    ], 'where a mapped lens may stand');
  });

  it(`${AC[7]} a 120° equidistant lens in 16:9, whose corner lies 68.8° off the axis, is refused, naming fov and the angle, and a 96° one is presented`, () => {
    none([
      ...notPresented('a 96° equidistant lens', plainView({ mapping: 'equidistant' })), ...notRefused('a 120° equidistant lens', plainView({ mapping: 'equidistant', fov: 120 }), [/fov/, /68\.8/]),
    ], 'how wide a mapped lens may be');
  });
});
