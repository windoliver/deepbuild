import { describe, expect, it } from 'vitest';
import {
  AC, DOORS, PLANTED, brief, docId, failsNaming, isId, judge, none, overlayCheck, planDoc, resultOf, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac4;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} doors declared in the right place and built 0.40 m along their walls`, () => {
  it(`${ID} under the planted builder the plan pass passes and the section pass fails, naming each door`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(6), document: planDoc(), check: overlayCheck() }], PLANTED.doorAlong);
    const [plan, section] = [resultOf(row!, 'plan'), resultOf(row!, 'section')];
    expect(plan['holds'], `the plan pass holds: ${brief(plan)}`).toBe(true);
    expect(section['holds'], `the section pass fails: ${brief(section)}`).toBe(false);
    none(Object.keys(DOORS).flatMap((door) => failsNaming(row!, isId(door), door)), `plan.overlay under ${PLANTED.doorAlong}`);
  });
});
