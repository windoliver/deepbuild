import { describe, expect, it } from 'vitest';
import { PLANT_TRIANGLES_APART, squareProblems, useDeepGpu, useOut } from './helpers.ts';

const bin = useDeepGpu();
const out = useOut();

describe('AC2 #5703.be3fab37 a translucent square of two triangles shows one color, with no seam along their shared diagonal', () => {
  it('AC2 #5703.be3fab37 a square filled at opacity 0.5, drawn by deep-shell as two triangles along its diagonal, has one color at alpha 0.5 on every pixel inside it', () => {
    const { problems, inside } = squareProblems(bin(), out());
    expect(problems).toEqual([]);
    expect(inside, 'every pixel of the 80 × 80 square is read').toBe(6400);
  }, 600_000);

  it(`AC2 #5703.be3fab37 deep-shell covering each triangle's edges on its own (--planted ${PLANT_TRIANGLES_APART}) fails, every pixel off the one color lying on the shared diagonal`, () => {
    const { problems, offenders } = squareProblems(bin(), out(), PLANT_TRIANGLES_APART);
    expect(problems.filter((p) => p.startsWith('BLOCKED')), 'every reading is there').toEqual([]);
    expect(problems.length, 'the square is not one color').toBe(1);
    expect(offenders.length, 'pixels along the diagonal are off the one color').toBeGreaterThan(40);
    expect(offenders.filter((o) => o.diagonal > 1.5), 'every pixel off the one color lies on the shared diagonal').toEqual([]);
  }, 600_000);
});
