import { expect, it } from 'vitest';
import { BOUND, CITED_LINE, KEPT_LINE, keptLine, lineAtHead, MIXED, type Notes, notes, ODD, PLAIN, PLAIN_ONLY, reader, touched } from './helpers.ts';

let mixedNotes: Notes | undefined;
const mixed = (): Notes => (mixedNotes ??= notes(MIXED));
let plainNotes: Notes | undefined;
const plain = (): Notes => (plainNotes ??= notes(PLAIN_ONLY));

async function commitB(n: Notes): Promise<{ named: string[]; follow: (name: string, line: number) => number | null }> {
  const { diffOf, follow, hunks } = await reader();
  const read = hunks(diffOf(n.checkout, n.A, n.B, 0));
  return { named: [...new Set(read.map((h) => h.file))].sort(), follow: (name, line) => follow(name, line, read) };
}

it('#3856.5f2b0bc8 hunks names the files git says the commit touched, for names with spaces, tabs and double quotes', async () => {
  const n = mixed();
  const { named } = await commitB(n);
  expect(named, 'the file names of hunks, over the package\'s own -U0 diff of commit B, are the names git diff --name-only -z gives').toEqual(touched(n, n.A, n.B));
}, BOUND);

for (const [label, name] of ODD) {
  it(`#3856.5f2b0bc8 follow sees the commit change a cited line of a file whose name holds ${label}, and move a line below it`, async () => {
    const n = mixed();
    const { follow } = await commitB(n);
    expect({ cited: follow(name, CITED_LINE), below: follow(name, KEPT_LINE) }, `B put two lines where line ${CITED_LINE} of ${JSON.stringify(name)} was, so that line is gone and line ${KEPT_LINE} moved down`)
      .toEqual({ cited: null, below: lineAtHead(n, name, keptLine(name)) });
  }, BOUND);
}

it('#3856.b685f0e8 hunks names a file with a plain name, beside files whose names hold spaces, tabs and double quotes', async () => {
  const n = mixed();
  const { named, follow } = await commitB(n);
  expect({ named: named.filter((name) => name === PLAIN), cited: follow(PLAIN, CITED_LINE), below: follow(PLAIN, KEPT_LINE) })
    .toEqual({ named: [PLAIN], cited: null, below: lineAtHead(n, PLAIN, keptLine(PLAIN)) });
}, BOUND);

it('#3856.b685f0e8 in a change of plain names only, hunks names the files git says the commit touched and follow sees each cited line changed', async () => {
  const n = plain();
  const { named, follow } = await commitB(n);
  expect({ named, followed: PLAIN_ONLY.map((name) => [follow(name, CITED_LINE), follow(name, KEPT_LINE)]) })
    .toEqual({ named: touched(n, n.A, n.B), followed: PLAIN_ONLY.map((name) => [null, lineAtHead(n, name, keptLine(name))]) });
}, BOUND);
