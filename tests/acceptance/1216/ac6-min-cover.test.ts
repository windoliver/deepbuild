import { describe, it } from 'vitest';
import { AC, FULL, PLANTED, TIMEOUT, VAULT, coverFixture, docId, failsNaming, look, names, none, useShow, useTemp, type Seen } from './helpers.ts';

const ID = AC.ac6;
const bin = useShow([FULL]);
const temp = useTemp();

const inferredOn = (seen: Seen, part: string, cover: string): string[] =>
  names(seen.line, 'Inferred') ? [] : [`the line ${JSON.stringify(seen.line)} leaves Inferred off though ${part} (inferred) covers ${cover} of the frame`];

describe(`${ID} Inferred is on the line only when inferred parts cover min_cover of the object-ID target`, () => {
  it(`${ID} inferred parts covering 0.4% leave Inferred off the line, and covering 0.6% put it on, with min_cover 0.5%`, () => {
    const [under] = look(bin(FULL), temp(), docId(61), coverFixture(docId(61), { size: [0.4, 0.5] }, 'opaque'), [30]);
    const [over] = look(bin(FULL), temp(), docId(62), coverFixture(docId(62), { size: [0.5, 0.6] }, 'opaque'), [30]);
    none(names(under!.line, 'Inferred') ? [`at 0.4% the line ${JSON.stringify(under!.line)} names Inferred`] : [], 'under min_cover Inferred is off');
    none(inferredOn(over!, VAULT, '0.6%'), 'over min_cover Inferred is on');
  }, TIMEOUT);

  it(`${ID} an inferred ${VAULT} seen through a see-through wall puts Inferred on the line; a planted line reading coverage from the color pass fails, naming ${VAULT}`, () => {
    const document = coverFixture(docId(63), { size: [1.5, 1] }, 'see-through');
    const [seen] = look(bin(FULL), temp(), docId(63), document, [30]);
    none(inferredOn(seen!, VAULT, '3%'), `the ${VAULT} behind the see-through wall counts`);
    const [planted] = look(bin(FULL), temp(), docId(63), document, [30], { planted: PLANTED.coverFromColor });
    failsNaming(inferredOn(planted!, VAULT, '3%'), VAULT, `the planted coverage from the color pass (${PLANTED.coverFromColor})`);
  }, TIMEOUT);
});
