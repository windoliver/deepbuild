import { describe, it } from 'vitest';
import { BALL, flatPage, yard } from './fixtures.ts';
import { AC, none, presented, shown, useBin, useDir, type JsonObject } from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();
const GHOST = 'ghost_ball';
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

describe(`${AC[8]} what leaves_out may name, and where it may stand`, () => {
  it(`${AC[8]} a 3D camera's leaves_out naming an item and a collection is presented, and one naming an ID that resolves to nothing is refused with ref_unresolved, naming it`, () => {
    none([
      ...acceptedFailures('the yard whose camera leaves out the ball and the walker collection', yard({ leavesOut: [BALL.id, 'walker'] })),
      ...refusedFailures(`the yard whose camera leaves out ${GHOST}`, yard({ leavesOut: [BALL.id, GHOST] }), GHOST, 'ref_unresolved'),
    ], 'the IDs a 3D camera leaves out');
  });

  it(`${AC[8]} leaves_out on a 2D document's camera is refused, naming the field, while a 3D document's camera takes it and the 2D document without it is presented`, () => {
    none([
      ...acceptedFailures('the yard whose camera leaves out the ball', yard({ leavesOut: [BALL.id] })),
      ...acceptedFailures('the flat page without the field', flatPage()),
      ...refusedFailures('the flat page whose camera leaves its dot out', flatPage(['dot']), 'leaves_out'),
    ], 'leaves_out on a 2D and on a 3D document\'s camera');
  });
});
