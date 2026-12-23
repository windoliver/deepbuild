import { describe, it } from 'vitest';
import { GROUND, flatPage, yard } from './fixtures.ts';
import { AC, none, presented, shown, useBin, useDir, type JsonObject } from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();
function acceptedFailures(what: string, document: JsonObject): string[] {
  const { outcome, errors, reply } = presented(show(), dir(), document);
  return outcome === 'presented' && errors.length === 0 ? [] : [`${what} is ${outcome}, not presented: ${shown(reply)}`];
}
function refusedFailures(what: string, document: JsonObject, name: string, code?: string): string[] {
  const { outcome, errors, reply } = presented(show(), dir(), document);
  return [
    ...(outcome === 'presented' ? [`${what} is presented, not refused`] : []),
    ...(errors.some((e) => e.said.includes(name) && (code === undefined || e.code === code)) ? [] : [`${what} raises no ${code ?? 'error'} naming ${name}: ${shown(reply)}`]),
  ];
}

describe(`${AC[7]} what held may name, and where it may stand`, () => {
  it(`${AC[7]} a box held by a camera is presented, and one whose held.camera names no camera, an unknown ID or the ground, is refused with ref_unresolved, naming it`, () => {
    none([
      ...acceptedFailures('the yard whose box cam_a holds', yard({ as: 'held' })),
      ...['ghost_cam', GROUND].flatMap((by) => refusedFailures(`the yard whose box ${by} holds`, yard({ as: 'held', by }), by, 'ref_unresolved')),
    ], 'the camera that holds a box');
  });

  it(`${AC[7]} held on a 2D document's item is refused, naming the field, while the same document without it is presented`, () => {
    none([
      ...acceptedFailures('the flat page without the field', flatPage()),
      ...refusedFailures('the flat page whose dot is held', flatPage({ camera: 'cam' }), 'held'),
    ], "held on a 2D document's item");
  });
});
