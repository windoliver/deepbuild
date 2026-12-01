import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, none, presented, show, useBuilds, useFolders } from '../405/helpers.ts';
import { FLANK_SAMPLES, involuteFailures } from './geometry.ts';
import { AC, STRAIGHT_TEETH, builtSolid, evalCall, gearItem, mechRun, mechScene, probed, probesOf, providedCall } from './helpers.ts';
import { GEAR20, docId } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(1);
const probes = probesOf({ pitch: 'gear20.pitch_radius', base: 'gear20.base_radius', tip: 'gear20.tip_radius', root: 'gear20.root_radius' });
const gear = mechScene('A 20-tooth gear and its radii', { gear20: gearItem(20, 2, 6, { pos: [1, 1, 1] }), ...probes.items }, { drivers: probes.drivers });

describe(`${AC[1]} a 20-tooth gear is built from its numbers`, () => {
  it(`${AC[1]} a mech.gear with 20 teeth, module 2 mm and pressure angle 20° reads pitch radius 20 mm, base radius 18.794 mm, tip radius 22 mm and root radius 17.5 mm, and ${FLANK_SAMPLES} points on every flank of its built mesh lie within 0.01 mm of the involute of the base circle`, () => {
    const [shown, values, built] = mechRun(bin(FULL), folder(), [DOC], {}, [show(DOC, gear), evalCall(DOC, probes.paths), providedCall(DOC)]);
    presented(shown!, 'the 20-tooth gear');
    const read = (name: string): number => probed(values!, name, `the gear's ${name} radius`);
    expect(Math.abs(read('pitch') - 20), `pitch_radius reads 20 mm, got ${read('pitch')}`).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(read('base') - 18.794), `base_radius reads 18.794 mm, got ${read('base')}`).toBeLessThanOrEqual(0.0005);
    expect(Math.abs(read('tip') - 22), `tip_radius reads 22 mm, got ${read('tip')}`).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(read('root') - 17.5), `root_radius reads 17.5 mm, got ${read('root')}`).toBeLessThanOrEqual(1e-6);
    none(involuteFailures(builtSolid(built!, 'gear20', GEAR20.width, 'the 20-tooth gear').outline, GEAR20), 'every flank of the built mesh is the involute of the base circle');
  }, TIMEOUT);

  it(`${AC[1]} a planted provider that draws straight-sided teeth fails the involute reader, naming the first flank`, () => {
    const [, built] = mechRun(bin(FULL), folder(), [DOC], {}, [show(DOC, gear), providedCall(DOC)], STRAIGHT_TEETH);
    const failures = involuteFailures(builtSolid(built!, 'gear20', GEAR20.width, 'the straight-sided gear').outline, GEAR20);
    expect(failures[0] ?? 'no failure', `the reader fails the straight-sided teeth at the first flank; it reports:\n  ${failures.slice(0, 6).join('\n  ') || 'nothing'}`).toMatch(/^flank 0: /);
  }, TIMEOUT);
});
