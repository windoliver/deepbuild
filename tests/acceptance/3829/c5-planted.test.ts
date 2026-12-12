import { describe, it } from 'vitest';
import { PLANT_FIELD, PLANT_KIND, TIMEOUT, baseKindFields, coverageFailures, failsNaming, fieldFailures, fieldReplies, generator, kindsDump, listedKinds, none, useShow, withoutEntry, withoutRange } from './helpers.ts';

const bin = useShow();

describe('#3829.15ba35fd planted: a generator that drops a kind from the index fails criterion 4, and a deep_kinds that leaves out a field\'s range fails criterion 3', () => {
  it('#3829.15ba35fd a generator that drops a kind from the index fails criterion 4\'s check, naming the kind', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill, drift } = await generator();
    const judge = (text: string): string[] => [...drift(dump, text), ...coverageFailures(text, dump, 'the canvas skill')];
    const written = canvasSkill(dump);
    none(judge(written), 'criterion 4 on what the generator writes');
    failsNaming(judge(withoutEntry(written, PLANT_KIND)), [PLANT_KIND], `criterion 4 on a generator that drops ${PLANT_KIND}`);
  }, TIMEOUT); // deadline: a cold deep-show build and one dump; an hour turns a hang into a failure.

  it('#3829.15ba35fd a deep_kinds that leaves out a field\'s range fails criterion 3\'s comparison, naming the kind and the field', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill } = await generator();
    const listed = listedKinds(canvasSkill(dump), dump);
    const base = baseKindFields();
    const replies = fieldReplies(bin(), listed);
    none(fieldFailures(listed, replies, base), 'criterion 3 on deep_kinds as built');
    failsNaming(fieldFailures(listed, withoutRange(replies, PLANT_KIND, PLANT_FIELD), base), [PLANT_KIND, PLANT_FIELD], `criterion 3 on a deep_kinds without ${PLANT_KIND}.${PLANT_FIELD}'s range`);
  }, TIMEOUT); // deadline: a cold deep-show build, one dump and one run of a call per kind; an hour turns a hang into a failure.
});
