import { expect, it } from 'vitest';
import type { SendBackItem } from '../../../packages/checks-review/src/index.ts';
import { BOUND, LONG_RULE, MIXED, noFindings, type Notes, notes, ODD, openRows, type OpenRow, PLAIN, PLAIN_ONLY, runReview, shown, site, STALE_RULE, UNTOUCHED } from './helpers.ts';

let mixedNotes: Notes | undefined;
const mixed = (): Notes => (mixedNotes ??= notes(MIXED));
let plainNotes: Notes | undefined;
const plain = (): Notes => (plainNotes ??= notes(PLAIN_ONLY));

const sentBackOnA = (name: string): SendBackItem[] => [
  { rule: STALE_RULE, sites: [site(name)] },
  { rule: LONG_RULE, sites: [site(UNTOUCHED)] },
];
const stillOpen: OpenRow[] = [[LONG_RULE, [UNTOUCHED]]];

for (const [label, name] of ODD) {
  it(`#3856.5f2b0bc8 an item citing a line of a file whose name holds ${label} is no longer open once a commit changes that line`, async () => {
    const n = mixed();
    const result = await runReview(n, noFindings, n.B, { commit: n.A, items: sentBackOnA(name) });
    expect(openRows(result.open), `B changed line 2 of ${JSON.stringify(name)} and left ${UNTOUCHED} alone, so only the item on ${UNTOUCHED} stays open: ${shown(result)}`)
      .toEqual(stillOpen);
  }, BOUND);
}

it('#3856.b685f0e8 an item citing a line of a file with a plain name is no longer open once a commit changes that line, beside files with odd names', async () => {
  const n = mixed();
  const result = await runReview(n, noFindings, n.B, { commit: n.A, items: sentBackOnA(PLAIN) });
  expect(openRows(result.open), `B changed line 2 of ${PLAIN} and left ${UNTOUCHED} alone, so only the item on ${UNTOUCHED} stays open: ${shown(result)}`)
    .toEqual(stillOpen);
}, BOUND);

for (const name of PLAIN_ONLY) {
  it(`#3856.b685f0e8 in a change of plain names only, an item citing a line of ${name} is no longer open once a commit changes that line`, async () => {
    const n = plain();
    const result = await runReview(n, noFindings, n.B, { commit: n.A, items: sentBackOnA(name) });
    expect(openRows(result.open), `B changed line 2 of ${name} and left ${UNTOUCHED} alone, so only the item on ${UNTOUCHED} stays open: ${shown(result)}`)
      .toEqual(stillOpen);
  }, BOUND);
}
