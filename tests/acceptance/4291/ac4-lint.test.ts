import { describe, expect, it } from 'vitest';
import {
  AC, DEG_TOLERANCE, LINT, PIN, TIMEOUT, TWO_SECONDS, applied, auditOf, bakeOf, hingedBar, limitFailures, patchOf, prebuild, show,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[4];

describe(`${ID} the lint ${LINT} in a bake's issues`, () => {
  it(`${ID} the first criterion's bake lists ${LINT} as a warning naming pin, 0°, 10° and the audit's patch, and its patched twin's bake lists none`, () => {
    const w = hingedBar();
    const f = limitFailures(auditOf(w, TWO_SECONDS))[0];
    const ops = patchOf(f);
    expect(typeof ops, `the audit's limit failure carries a patch: ${typeof ops === 'string' ? ops : ''}; failure ${show(f)}`).not.toBe('string');
    const lints = bakeOf(w, TWO_SECONDS, [PIN]).issues.filter((i) => i['code'] === LINT);
    const failures: string[] = [];
    if (lints.length !== 1) failures.push(`the bake's issues hold ${lints.length} ${LINT} issues, not one`);
    const lint = lints[0] ?? {};
    if (lint['severity'] !== 'warning') failures.push(`its severity is ${show(lint['severity'])}, not warning`);
    if (!(Array.isArray(lint['ids']) && lint['ids'].includes(PIN))) failures.push(`its ids ${show(lint['ids'])} don't name ${PIN}`);
    if (typeof lint['measured'] !== 'number' || !(Math.abs(lint['measured']) <= DEG_TOLERANCE)) failures.push(`its measured is ${show(lint['measured'])}, not 0°`);
    if (typeof lint['limit'] !== 'number' || !(Math.abs(lint['limit'] - 10) <= DEG_TOLERANCE)) failures.push(`its limit is ${show(lint['limit'])}, not 10°`);
    if (show(lint['fix']) !== show(f?.['fix'])) failures.push(`its fix ${show(lint['fix'])} is not the audit's patch ${show(f?.['fix'])}`);
    const twin = bakeOf(applied(w, ops as Exclude<typeof ops, string>), TWO_SECONDS, [PIN]).issues.filter((i) => i['code'] === LINT);
    if (twin.length) failures.push(`the patched twin's bake still lists ${show(twin)}`);
    expect(failures, `${failures.join('\n')}\nthe ${LINT} issues: ${show(lints)}`).toEqual([]);
  }, TIMEOUT);
});
