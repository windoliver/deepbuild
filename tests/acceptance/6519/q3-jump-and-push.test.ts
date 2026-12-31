import { describe, expect, it } from 'vitest';
import {
  HERO, LEVEL, MOVES, PLATFORMER, TIMEOUT, brief, of, platformerDocument, readsOf, rowRead, rowsOf, useDeepShow, useScratch,
  type JsonObject,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const PUSH_INPUT = 'shove';
const ON_THE_GROUND = 60;
const IN_THE_AIR = 75;

function jumpAndPush(): JsonObject {
  const document = platformerDocument();
  const world = (document['worlds'] as JsonObject)[LEVEL] as JsonObject;
  (((world['bodies'] as JsonObject)[HERO] as JsonObject)['character'] as JsonObject)['jump'] = { height: 1 };
  (world['inputs'] as JsonObject)[PUSH_INPUT] = { kind: 'move', targets: [HERO], on: { control: MOVES, each: 'entry' }, data: { velocity: 'vec3(2, 0, 0)' } };
  return document;
}

describe('#6519 Q3: applied is judged per input, not per entry', () => {
  it('#6519.9eb502f4 Q3 one entry deriving a jump on a body in the air and a push on the same body reads the jump applied false not_grounded and the push applied true', () => {
    const { reads } = readsOf(bin(), scratch(), PLATFORMER, jumpAndPush(), (s) => {
      s.key('Space', ' ', ON_THE_GROUND);
      s.key('Space', ' ', IN_THE_AIR);
    }, of(MOVES), 'the ledge with a push on Space');
    expect(reads.length, 'two presses of Space').toBe(2);
    const [ground, air] = reads as [typeof reads[0], typeof reads[0]];
    expect(rowRead(rowsOf(ground, 'jump')[0]), `the press on the ground jumps: ${brief(ground.raw, 900)}`).toEqual({ applied: true, why: null, because: null });
    expect(
      { jump: rowRead(rowsOf(air, 'jump')[0]), push: rowRead(rowsOf(air, PUSH_INPUT)[0]) },
      `the press ${IN_THE_AIR - ON_THE_GROUND} steps after take-off: ${brief(air.raw, 1200)}`,
    ).toEqual({ jump: { applied: false, why: 'not_applied', because: 'not_grounded' }, push: { applied: true, why: null, because: null } });
  }, TIMEOUT);
});
