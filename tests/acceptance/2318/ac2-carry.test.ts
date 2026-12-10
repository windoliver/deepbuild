import { describe, expect, test } from 'vitest';
import { AC, BOX, SETS_POSE, TIMEOUT, ask, carryRead, named, prebuild, turnBake, type CarryRead } from './helpers.ts';

prebuild(['release']);

const shown = (r: CarryRead): string =>
  `the box's distance from the axis ${r.seconds.map((d, s) => `${s} s ${d.toFixed(3)} m`).join(', ')}; it has gone ${r.boxTurn?.toFixed(3)}° around of the disc's ${r.discTurn?.toFixed(3)}°`;

describe(`${AC[2]} a box set 1 m from the axis of the turning kinematic disc is carried around with it`, () => {
  test(`${AC[2]} the 1 kg box of half extent 0.25 m and friction 0.5 stays within 0.06 m of 1 m from the axis for the 6 s and goes around within 2° of the disc's 450°`, () => {
    const run = ask([turnBake(true)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = carryRead(run.replies[0]!, 'the box on the turning disc');
    if (read.seconds.length) console.log(shown(read));
    expect(read.failures, `the box on the turning disc:\n  ${read.failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} a planted wrapper that sets the disc's pose outright each step leaves the box where it was and fails, naming the box`, () => {
    const run = ask([turnBake(true)], SETS_POSE);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = carryRead(run.replies[0]!, `the box on the turning disc under ${SETS_POSE}`);
    if (read.seconds.length) console.log(`under ${SETS_POSE}: ${shown(read)}`);
    expect(read.boxTurn, `under ${SETS_POSE} the bake gives the box's states: ${read.failures.join('; ')}`).not.toBeNull();
    expect(Math.abs(read.boxTurn!), `under ${SETS_POSE} the box stays where it was, nowhere near around the axis`).toBeLessThan(10);
    named(read.failures, [BOX], `${SETS_POSE}, judged on the box`);
  }, TIMEOUT);
});
