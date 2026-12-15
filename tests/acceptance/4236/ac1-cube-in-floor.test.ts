import { describe, expect, it } from 'vitest';
import {
  AC, CUBE, DEPTH, FLOOR, THREE_SECONDS, TIMEOUT, UP, applied, auditOf, brief, cubeInFloor, movedFailures, oneOverlap, overlaps, patchOf,
  prebuild, show, stillFailures, type V3,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[1];
const PAIR = [CUBE, FLOOR] as const;
const raise = (d: number): V3 => [UP[0] * d, UP[1] * d, UP[2] * d];

describe(`${ID} a 1 m cube written 0.2 m into a static floor fails the audit at step 0 with a patch`, () => {
  it(`${ID} the audit over 3 s holds one penetration failure, at step 0, naming cube and floor and 0.2 m within 1 mm, and no later penetration or energy failure`, () => {
    const a = auditOf(cubeInFloor(), THREE_SECONDS);
    const failures = oneOverlap(a, PAIR, DEPTH, 'the cube written 0.2 m into the floor');
    expect(failures, `${failures.join('\n')}\nall failures: ${show(brief(a.failures))}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} the failure's patch raises the cube's pose/pos 0.2 m along the floor's normal, after which the audit passes and the cube's centre moves less than 1 mm in 3 s`, () => {
    const w = cubeInFloor();
    const f = overlaps(auditOf(w, THREE_SECONDS)).find((x) => x['step'] === 0);
    const ops = patchOf(f);
    expect(typeof ops, `the step-0 penetration failure's fix is a patch: ${typeof ops === 'string' ? ops : ''}; failure ${show(f)}`).not.toBe('string');
    const patch = ops as Exclude<typeof ops, string>;
    const failures = movedFailures(w, patch, CUBE, raise(DEPTH), 'the patch');
    const patched = applied(w, patch);
    const after = auditOf(patched, THREE_SECONDS);
    if (after.verdict !== 'PASS' || after.failures.length) failures.push(`the patched world's audit reads ${after.verdict}: ${show(brief(after.failures))}`);
    failures.push(...stillFailures(patched, CUBE, THREE_SECONDS, 'the patched cube'));
    expect(failures, `${failures.join('\n')}\nthe patch: ${show(patch)}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} written 0.2 m and 0.5 m in, the cube fails at step 0 naming each depth within 1 mm, with a patch that raises it by that depth`, () => {
    const failures = [DEPTH, 0.5].flatMap((d) => {
      const w = cubeInFloor(d);
      const a = auditOf(w, THREE_SECONDS);
      const what = `the cube written ${d} m in`;
      const out = oneOverlap(a, PAIR, d, what);
      const ops = patchOf(overlaps(a).find((x) => x['step'] === 0));
      if (typeof ops === 'string') out.push(`${what}: ${ops}`);
      else out.push(...movedFailures(w, ops, CUBE, raise(d), `${what}, its patch`));
      return out.length ? [...out, `${what}: all failures ${show(brief(a.failures))}`] : out;
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
