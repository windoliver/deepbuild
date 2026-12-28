import { describe, expect, it } from 'vitest';
import { atSeconds, criterion8, named, none, pieceWhoseLeftStickIsShaped, prebuildDeepInput, same, stickEntry, trackOfOneSession, type Entry, type JsonObject } from './helpers.ts';

const CRITERION = 'With `dead_zone` 0.2 and `outer` 0.9, a coarse stick whose raw x holds 0.9 writes 64, and one whose raw x holds 0.55 writes 32; a planted shaper that ignores `outer` writes 56 for the first and fails, naming the stick';
const AC = criterion8(CRITERION);

prebuildDeepInput();

const DEAD_ZONE = 0.2;
const OUTER = 0.9;
const rescaled = (raw: number, outer: number): number => Math.min(1, Math.max(0, (raw - DEAD_ZONE) / (outer - DEAD_ZONE)));
const coarse = (raw: number, outer: number): number => Math.round(64 * rescaled(raw, outer));

function held(rawX: number): Entry[] {
  const doc = pieceWhoseLeftStickIsShaped(`outer-${rawX}`, { outer: OUTER });
  const ops: JsonObject[] = [{ op: 'pad', stick: 'left', value: [rawX, 0], t: atSeconds(1) }, { op: 'advance', t: atSeconds(2) }];
  return trackOfOneSession(doc, ops, `the left stick's raw x held at ${rawX} with dead_zone 0.2 and outer 0.9`).filter((e) => e.control === 'moves');
}

describe(`${AC} a stick's outer edge`, () => {
  it(`${AC} with dead_zone 0.2 and outer 0.9, a coarse stick whose raw x holds 0.9 writes 64, and one whose raw x holds 0.55 writes 32; a shaper that ignores outer writes 56 for the first and fails here, the failure naming the stick`, () => {
    expect([coarse(0.9, OUTER), coarse(0.55, OUTER), coarse(0.9, 1)], 'the criterion\'s values: 64, 32, and 56 for a shaper that ignores outer').toEqual([64, 32, 56]);
    const failures: string[] = [];
    for (const [raw, x] of [[0.9, 64], [0.55, 32]] as const) {
      const entries = held(raw);
      if (entries.length !== 1 || !same(entries[0]!.value, stickEntry('left', x, 0))) failures.push(`the stick left, raw x ${raw}: it writes ${entries.map(named).join('; ') || 'nothing'}, want one entry (${x}, 0)`);
    }
    none(failures, 'the left stick with dead_zone 0.2 and outer 0.9');
  });
});
