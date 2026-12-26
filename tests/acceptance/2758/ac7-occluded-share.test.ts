import { describe, it } from 'vitest';
import { BALL, BEHIND, CRATE, crateBehindBall, type Through } from './fixtures.ts';
import { AC, framing, none, shown, useBin, useDir, type JsonValue } from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();

describe(`${AC[7]} a kept crate wholly behind the ball`, () => {
  it(`${AC[7]} the crate's occluded share is 0 through camera A, which leaves the ball out, and 1 through camera B, the ball its occluder`, () => {
    const out = dir();
    const judged = (through: Through, share: number, occluders: readonly string[]): string[] => {
      const { shares, row } = framing(show(), out, crateBehindBall(through), BEHIND);
      const read = shares.filter((s) => s.item === CRATE);
      return read.length > 0 && read.every((s) => s.value === share && String(s.occluders) === String(occluders))
        ? [] : [`through ${through} the ${CRATE}'s occluded share reads ${shown(read as unknown as JsonValue)}, not ${share} behind ${occluders.join(', ') || 'nothing'}: ${shown(row, 900)}`];
    };
    none([...judged('cam_a', 0, []), ...judged('cam_b', 1, [BALL.id])], 'the occluded share of the crate behind the ball');
  });
});
