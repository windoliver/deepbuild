import { describe, it } from 'vitest';
import { AC, FULL, HONEST, MURAL_JOB, MURAL_RECEIPT, TEXT_JOB, TIMEOUT, docId, hall, judge, mentions, none, refusedNaming, statue, useShow, useTemp } from './helpers.ts';

const ID = AC.ac3;
const bin = useShow([FULL]);
const temp = useTemp();

describe(`${ID} an asset a generation job made is marked only photo_rebuilt from photographs or generated`, () => {
  it(`${ID} the generated mural marked documented is refused, naming the mural and its texture job's receipt`, () => {
    const [mural] = judge(bin(FULL), temp(), [{ doc: docId(31), document: hall(docId(31), { muralKind: 'documented' }), checks: [HONEST] }], { jobs: [MURAL_JOB] });
    none(refusedNaming(mural!.rows[0], 'the mural marked documented', (i) => mentions(i, 'mural') && JSON.stringify(i).includes(MURAL_RECEIPT), `mural and the receipt ${MURAL_RECEIPT}`), 'the generated mural marked documented is refused');
  }, TIMEOUT);

  it(`${ID} a statue mesh from a job whose input is a prompt, marked photo_rebuilt, is refused, naming the job's inputs`, () => {
    const [made] = judge(bin(FULL), temp(), [{ doc: docId(32), document: statue(docId(32), 'prompt', { value: 0.004, method: 'scan' }), checks: [HONEST] }], { jobs: [TEXT_JOB] });
    none(refusedNaming(made!.rows[0], 'the statue from a prompt marked photo_rebuilt', (i) => JSON.stringify(i).includes('prompt'), "the job's inputs (its prompt)"), 'the mesh from text marked photo_rebuilt is refused');
  }, TIMEOUT);
});
