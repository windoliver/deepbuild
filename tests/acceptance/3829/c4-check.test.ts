import { describe, expect, it } from 'vitest';
import { CANVAS, PLANT_KIND, PLANTED_NAME, TIMEOUT, checkCli, coverageFailures, dumpKinds, failsNaming, generator, kindsDump, none, read, useShow, withoutEntry, withoutKind, withPlantedEntry } from './helpers.ts';

const bin = useShow();

describe('#3829.3191c858 the generator\'s check fails when a kind in the core\'s dump is missing from the index, and when the index lists one the dump lacks', () => {
  it('#3829.3191c858 the check passes on what the generator writes and on the skill the checkout ships, whose index holds every kind of the dump but test fixtures, and no other', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill, drift } = await generator();
    const written = canvasSkill(dump);
    expect(dumpKinds(dump), `the dump holds ${PLANT_KIND}`).toContain(PLANT_KIND);
    none(drift(dump, written), 'drift(dump, what canvasSkill(dump) writes)');
    none(drift(dump, read(CANVAS)), `drift(dump, ${CANVAS})`);
    none(coverageFailures(written, dump, 'the generated canvas skill'), 'the generated index against the dump');
    expect(checkCli(), 'node scripts/canvas-skill.mjs --check').toEqual({ status: 0, stderr: '' });
  }, TIMEOUT); // deadline: two deep-show builds, a dump and the check; an hour turns a hang into a failure.

  it('#3829.3191c858 the check fails naming the kind when the index leaves out a kind the dump holds, when the dump lacks a kind the index lists, and when the index lists a kind no dump holds', async () => {
    const dump = kindsDump(bin());
    const { canvasSkill, drift } = await generator();
    const written = canvasSkill(dump);
    none(drift(dump, written), 'drift(dump, what canvasSkill(dump) writes), before the plants');
    none(coverageFailures(written, dump, 'the generated canvas skill'), 'the generated index against the dump, before the plants');
    failsNaming(drift(dump, withoutEntry(written, PLANT_KIND)), [PLANT_KIND], `an index without ${PLANT_KIND}`);
    failsNaming(drift(withoutKind(dump, PLANT_KIND), written), [PLANT_KIND], `a dump without ${PLANT_KIND} beside an index that lists it`);
    failsNaming(drift(dump, withPlantedEntry(written, PLANT_KIND, PLANTED_NAME)), [PLANTED_NAME], `an index that lists ${PLANTED_NAME}`);
  }, TIMEOUT); // deadline: a cold deep-show build and one dump; an hour turns a hang into a failure.
});
