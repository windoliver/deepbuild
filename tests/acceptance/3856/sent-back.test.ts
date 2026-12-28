import { expect, it } from 'vitest';
import { about, BOUND, MIXED, type Notes, notes, ODD, oneFindingPerFile, PLAIN, PLAIN_ONLY, runReview, sentFiles, shown, siteRow, touched, UNTOUCHED } from './helpers.ts';

let mixedNotes: Notes | undefined;
const mixed = (): Notes => (mixedNotes ??= notes(MIXED));
let plainNotes: Notes | undefined;
const plain = (): Notes => (plainNotes ??= notes(PLAIN_ONLY));

for (const [label, name] of ODD) {
  it(`#3856.6309d4d3 a finding on a file whose name holds ${label} is sent back, not dropped`, async () => {
    const n = mixed();
    const result = await runReview(n, oneFindingPerFile([...MIXED, UNTOUCHED]), n.A);
    expect(about(result, name), `the finding on ${JSON.stringify(name)} line 2 is sent back and not dropped: ${shown(result)}`)
      .toEqual({ sent: [siteRow(name)], dropped: [] });
  }, BOUND);
}

it('#3856.6309d4d3 with one finding per file, the files sent back are the files git says the change touched', async () => {
  const n = mixed();
  const result = await runReview(n, oneFindingPerFile([...MIXED, UNTOUCHED]), n.A);
  expect(sentFiles(result), `every file the change touched has its finding sent back: ${shown(result)}`).toEqual(touched(n, n.base, n.A));
}, BOUND);

it('#3856.b685f0e8 a finding on a file with a plain name is sent back, beside files whose names hold spaces, tabs and double quotes', async () => {
  const n = mixed();
  const result = await runReview(n, oneFindingPerFile([...MIXED, UNTOUCHED]), n.A);
  expect(about(result, PLAIN), `the finding on ${PLAIN} line 2 is sent back and not dropped: ${shown(result)}`)
    .toEqual({ sent: [siteRow(PLAIN)], dropped: [] });
}, BOUND);

it('#3856.b685f0e8 in a change of plain names only, the files sent back are the files git says the change touched', async () => {
  const n = plain();
  const result = await runReview(n, oneFindingPerFile([...PLAIN_ONLY, UNTOUCHED]), n.A);
  expect({ sent: sentFiles(result), dropped: result.dropped }, `every plain file the change touched has its finding sent back: ${shown(result)}`)
    .toEqual({ sent: touched(n, n.base, n.A), dropped: [] });
}, BOUND);
