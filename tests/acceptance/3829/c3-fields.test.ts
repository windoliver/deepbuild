import { describe, expect, it } from 'vitest';
import { TIMEOUT, baseKindFields, fieldFailures, fieldReplies, generator, kindsDump, listedKinds, none, useShow } from './helpers.ts';

const bin = useShow();

describe('#3829.c5f68705 for every listed kind, one deep_kinds call returns its fields as the merge base\'s skill lists them', () => {
  it('#3829.c5f68705 for every kind the generated index lists, one deep_kinds field call returns every field, and each field\'s name, type, unit, range and default equal the merge base\'s skill\'s', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill } = await generator();
    const listed = listedKinds(canvasSkill(dump), dump);
    const base = baseKindFields();
    expect(listed.filter((k) => base.has(k)).length, `the index lists kinds the merge base's skill lists too: ${listed.join(', ')}`).toBeGreaterThan(0);
    none(fieldFailures(listed, fieldReplies(bin(), listed), base), `deep_kinds against the merge base's skill for ${listed.length} listed kinds`);
  }, TIMEOUT); // deadline: a cold deep-show build, one dump and one run of a call per kind; an hour turns a hang into a failure.
});
