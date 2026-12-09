import { describe, expect, it } from 'vitest';
import {
  AC, CUBE, DEPTH, HOLD, LID, THREE_SECONDS, TIMEOUT, auditOf, brief, cubeInHeldLid, oneOverlap, overlaps, prebuild, show,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[5];
const WHY = new RegExp(`hinge|joint|${HOLD}`, 'i');

describe(`${ID} a cube written into a body a hinge holds gets its fix as text`, () => {
  it(`${ID} the cube written 0.2 m into the hinged lid fails at step 0 naming both and 0.2 m, its fix text with no patch that says a joint holds the lid`, () => {
    const a = auditOf(cubeInHeldLid(), THREE_SECONDS);
    const failures = oneOverlap(a, [CUBE, LID], DEPTH, 'the cube in the hinged lid', (f) => f['rule'] === 'penetration');
    const fix = overlaps(a).find((x) => x['step'] === 0)?.['fix'];
    if (typeof fix !== 'string') failures.push(`its fix is ${show(fix)}, not text`);
    else if (!WHY.test(fix)) failures.push(`its fix doesn't say why no patch is given, that a hinge holds ${LID}: ${show(fix)}`);
    expect(failures, `${failures.join('\n')}\nall failures: ${show(brief(a.failures))}`).toEqual([]);
  }, TIMEOUT);
});
