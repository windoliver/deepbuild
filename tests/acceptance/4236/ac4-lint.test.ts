import { describe, expect, it } from 'vitest';
import {
  AC, CUBE, DEPTH, FLOOR, LINT, MM, THREE_SECONDS, TIMEOUT, auditOf, bakeOf, cubeInFloor, issuesOf, overlaps, prebuild, show,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[4];
const BAKED = 12;

describe(`${ID} the lint ${LINT} in a bake's issues`, () => {
  it(`${ID} the first criterion's bake lists ${LINT} as a warning naming cube and floor, 0.2 m and the audit's patch, and its clean twin's bake lists none`, () => {
    const w = cubeInFloor();
    const f = overlaps(auditOf(w, THREE_SECONDS)).find((x) => x['step'] === 0);
    const lints = issuesOf(bakeOf(w, BAKED, [CUBE])).filter((i) => i['code'] === LINT);
    const failures: string[] = [];
    if (lints.length !== 1) failures.push(`the bake's issues hold ${lints.length} ${LINT} issues, not one`);
    const lint = lints[0] ?? {};
    if (lint['severity'] !== 'warning') failures.push(`its severity is ${show(lint['severity'])}, not warning`);
    const ids = Array.isArray(lint['ids']) ? lint['ids'] : [];
    if (!ids.includes(CUBE) || !ids.includes(FLOOR)) failures.push(`its ids ${show(lint['ids'])} don't name ${CUBE} and ${FLOOR}`);
    const m = lint['measured'];
    if (typeof m !== 'number' || !(Math.abs(m - DEPTH) <= MM)) failures.push(`its measured is ${show(m)}, not ${DEPTH} m within 1 mm`);
    if (!Array.isArray(f?.['fix'])) failures.push(`the audit's step-0 penetration failure carries no patch to compare with: ${show(f)}`);
    else if (show(lint['fix']) !== show(f['fix'])) failures.push(`its fix ${show(lint['fix'])} is not the audit's patch ${show(f['fix'])}`);
    const clean = issuesOf(bakeOf(cubeInFloor(0), BAKED, [CUBE])).filter((i) => i['code'] === LINT);
    if (clean.length) failures.push(`the clean twin's bake, the cube written resting on the floor, still lists ${show(clean)}`);
    expect(failures, `${failures.join('\n')}\nthe ${LINT} issues: ${show(lints)}`).toEqual([]);
  }, TIMEOUT);
});
