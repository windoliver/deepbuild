import { describe, expect, it } from 'vitest';
import { FLOATING, PLANTED_ANY_CONTACT, TIMEOUT, audited, bookUnderShelf, none, onlyFaultFailures, sceneCheck, some, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.791a8803';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} a book held up only by the shelf above it`, () => {
  it(`${ID} a book whose top touches a shelf's underside, with air below it, fails, and the planted audit that counts any contact passes it and fails this test naming the book`, () => {
    const what = 'the scene audit of the book under the shelf';
    const row = audited(bin(), folder(), { doc: bookUnderShelf(), check: sceneCheck() }, 'the book under the shelf');
    none(onlyFaultFailures(row, FLOATING, ['book'], what), 'the book under the shelf fails, naming the book');
    const planted = audited(bin(), folder(), { doc: bookUnderShelf(), check: sceneCheck(), planted: PLANTED_ANY_CONTACT }, 'the book under the planted audit');
    const failures = onlyFaultFailures(planted, FLOATING, ['book'], `${what} under ${PLANTED_ANY_CONTACT}`);
    some(failures, 'the planted audit that counts any contact fails this test');
    expect(failures.some((f) => f.includes('[book]')), `the planted audit's failure names the book: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
