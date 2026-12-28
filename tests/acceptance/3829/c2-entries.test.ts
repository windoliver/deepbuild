import { describe, it } from 'vitest';
import { CANVAS, TIMEOUT, entryFailures, generator, kindsDump, none, read, useShow } from './helpers.ts';

const bin = useShow();

describe('#3829.a030330d every kind the section lists has its name and a written line, and no entry\'s name begins test.', () => {
  it('#3829.a030330d in the generated canvas skill and the one the checkout ships, each listed kind\'s entry holds its name and the written line the core\'s dump gives it, and no entry\'s name begins test.', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill } = await generator();
    none(entryFailures(canvasSkill(dump), dump, 'the generated canvas skill'), 'the generated canvas skill\'s index');
    none(entryFailures(read(CANVAS), dump, CANVAS), `${CANVAS}'s index`);
  }, TIMEOUT); // deadline: a cold deep-show build and one dump; an hour turns a hang into a failure.
});
