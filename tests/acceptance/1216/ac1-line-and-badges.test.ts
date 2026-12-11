import { describe, it } from 'vitest';
import { AC, FULL, PLANTED, TIMEOUT, badged, docId, entry, failsNaming, hall, look, names, none, useShow, useTemp, type Seen } from './helpers.ts';

const ID = AC.ac1;
const bin = useShow([FULL]);
const temp = useTemp();
const RESTORED = [entry(30, 'state', 'restored')];
const EXTRA = ['Documented', 'Inferred', 'Generated'];

function everyPartFailures(seen: Seen): string[] {
  if (seen.line === null) return [`the frame with every part on screen draws no disclosure line; it draws ${JSON.stringify(seen.texts)}`];
  const failures = ['Inferred', 'Generated'].filter((word) => !names(seen.line, word)).map((word) => `the line ${JSON.stringify(seen.line)} doesn't name ${word}`);
  if (!badged(seen, 'roof', 'Inferred')) failures.push(`the roof's card shows no Inferred badge; the frame draws ${JSON.stringify(seen.texts)}`);
  if (!badged(seen, 'mural', 'Generated')) failures.push(`the mural's card shows no Generated badge; the frame draws ${JSON.stringify(seen.texts)}`);
  return failures;
}
const cliffOnlyFailures = (seen: Seen): string[] =>
  EXTRA.filter((word) => names(seen.line, word)).map((word) => `on the frame that shows only the cliff the line ${JSON.stringify(seen.line)} names ${word}`);

describe(`${ID} the disclosure line lists the kinds the frame shows, and inferred and generated parts carry badges`, () => {
  it(`${ID} with every part on screen the line names Inferred and Generated and the roof's and the mural's cards show their badges`, () => {
    const [seen] = look(bin(FULL), temp(), docId(11), hall(docId(11)), [60], { track: RESTORED });
    none(everyPartFailures(seen!), 'the restored fixture with every part on screen');
  }, TIMEOUT);

  it(`${ID} on a frame that shows only the cliff the line names no other kind; a planted line listing the document's kinds fails there, naming Documented, Inferred and Generated`, () => {
    const [seen] = look(bin(FULL), temp(), docId(12), hall(docId(12), { view: 'cliff' }), [60], { track: RESTORED });
    none(cliffOnlyFailures(seen!), 'the frame that shows only the cliff');
    const [planted] = look(bin(FULL), temp(), docId(12), hall(docId(12), { view: 'cliff' }), [60], { track: RESTORED, planted: PLANTED.lineFromDocument });
    for (const word of EXTRA) failsNaming(cliffOnlyFailures(planted!), word, `the planted line from the document's kinds (${PLANTED.lineFromDocument})`);
  }, TIMEOUT);
});
