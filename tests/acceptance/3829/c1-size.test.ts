import { describe, expect, it } from 'vitest';
import { CANVAS, CEILING, TIMEOUT, generator, kindsDump, none, read, sizeFailures, sizeOf, baseSkill, useShow } from './helpers.ts';

const bin = useShow();

describe('#3829.77dc26b6 the Kinds section of the generated canvas skill is at most 10,000 bytes, and the canvas skill\'s count falls by the difference', () => {
  it('#3829.77dc26b6 the generated canvas skill\'s Kinds section is at most 10,000 bytes, and the skill falls from the merge base\'s by what its Kinds section falls, in bytes and in o200k_base tokens', async () => {
    const { canvasSkill } = await generator();
    const generated = canvasSkill(kindsDump(bin()));
    const was = sizeOf(baseSkill());
    expect(was.sectionBytes, 'the merge base\'s fixture holds its Kinds section, over the ceiling').toBeGreaterThan(CEILING);
    none(sizeFailures(generated, 'the generated canvas skill'), `the generated canvas skill against the merge base's (${JSON.stringify(was)}): ${JSON.stringify(sizeOf(generated))}`);
  }, TIMEOUT); // deadline: a cold deep-show build and one dump; an hour turns a hang into a failure.

  it('#3829.77dc26b6 the canvas skill as the checkout ships it is what the generator writes, so the count of the skill a session loads falls with it', async () => {
    const { canvasSkill } = await generator();
    const generated = canvasSkill(kindsDump(bin()));
    const shipped = read(CANVAS);
    expect(shipped === generated, `${CANVAS} is byte for byte what scripts/canvas-skill.mjs writes (${shipped.length} against ${generated.length} characters)`).toBe(true);
    none(sizeFailures(shipped, CANVAS), `${CANVAS}: ${JSON.stringify(sizeOf(shipped))}`);
  }, TIMEOUT); // deadline: a cold deep-show build and one dump; an hour turns a hang into a failure.
});
