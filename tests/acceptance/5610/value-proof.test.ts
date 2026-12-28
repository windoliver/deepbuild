import { describe, expect, it } from 'vitest';
import { CALL, PLANTED_BODY, TIMEOUT, bodyStepNamed, issuesOf, liveRow, reliefPayload, shown, useDir, useGpu } from './helpers.ts';

const ID = '#5610.b0595a31';
const gpu = useGpu();
const dir = useDir();

describe(`${ID} core.bump@1's body carries the bounds the value proof needs`, () => {
  it(`${ID} the shipped core.bump@1 passes the value proof, and a planted body without the bounds is refused operator.value, naming the step, on the noop lane`, () => {
    const shipped = liveRow(gpu(), dir(), 'relief', reliefPayload());
    expect(issuesOf(shipped).filter((i) => i['code'] === 'operator.value'), `the shipped body raises no operator.value: ${shown(shipped['issues'])}`).toEqual([]);
    expect(shipped['state'], `the material calling the shipped core.bump@1 passes check: ${shown(shipped)}`).toBe('live');
    const planted = liveRow(gpu(), dir(), 'relief', reliefPayload(), PLANTED_BODY);
    expect(planted['state'], `under --planted ${PLANTED_BODY} the same document is refused at check: ${shown(planted)}`).toBe('refused');
    const value = issuesOf(planted).filter((i) => i['code'] === 'operator.value' && i['severity'] === 'error');
    const named = value.map(bodyStepNamed).filter((s): s is string => s !== null);
    expect(named.length, `under --planted ${PLANTED_BODY} an operator.value error names a step of the inlined call's body (${CALL}__<step>): ${shown(planted['issues'])}`).toBeGreaterThan(0);
    console.log(`${ID}: --planted ${PLANTED_BODY} is refused operator.value at ${[...new Set(named)].join(', ')}`);
  }, TIMEOUT);
});
