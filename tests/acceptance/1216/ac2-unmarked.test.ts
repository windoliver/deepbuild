import { describe, it } from 'vitest';
import { AC, FULL, HONEST, MURAL_JOB, TIMEOUT, UNMARKED_TILE, docId, hall, judge, mentions, none, refusedNaming, rowLine, useShow, useTemp, type Row } from './helpers.ts';

const ID = AC.ac2;
const bin = useShow([FULL]);
const temp = useTemp();

const passes = (row: Row | undefined, what: string): string[] => row?.result === 'PASS' ? [] : [`${what} doesn't pass: ${row ? rowLine(row) : 'no row in the verdict'}`];

describe(`${ID} an unmarked part with no marked ancestor is refused at check in a depicts: real document`, () => {
  it(`${ID} the fixture with ${UNMARKED_TILE} unmarked and outside the roof is refused, naming ${UNMARKED_TILE}; the marked fixture and the same document without depicts: real pass`, () => {
    const [marked, unmarked, outside] = judge(bin(FULL), temp(), [
      { doc: docId(21), document: hall(docId(21)), checks: [HONEST] },
      { doc: docId(22), document: hall(docId(22), { unmarkedTile: true }), checks: [HONEST] },
      { doc: docId(23), document: hall(docId(23), { unmarkedTile: true, depicts: false }), checks: [HONEST] },
    ], { jobs: [MURAL_JOB] });
    none(passes(marked!.rows[0], 'the fixture with every part marked'), 'the marked fixture passes at check');
    none(refusedNaming(unmarked!.rows[0], `the fixture with ${UNMARKED_TILE} unmarked`, (i) => mentions(i, UNMARKED_TILE), UNMARKED_TILE), `the unmarked ${UNMARKED_TILE} is refused, named`);
    none(passes(outside!.rows[0], `the same document without depicts: real`), 'outside depicts: real the same document passes');
  }, TIMEOUT);
});
