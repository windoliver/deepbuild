import { describe, expect, test } from 'vitest';
import { AC, ALL, REFERENCE, TIMEOUT, WASM32, askWasm32, bakeOf, kitCall, passFailures, show } from './helpers.ts';

describe(`${Object.values(AC).join(' ')} the seven fixtures pass in the reference backend's wasm32 build`, () => {
  test(`${Object.values(AC).join(' ')} wasm32: Rapier 0.36.1 passes roll_sphere, roll_cylinder, roll_hoop_inertia, spin_long_axis, spin_tumble_size, spin_tumble_turn and sensor_rest`, () => {
    const run = askWasm32([{ call: 'behavior_fixtures' }, kitCall(), ...ALL.map(bakeOf)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [fixtures, report] = [run.replies[0]!, run.replies[1]!];
    const failures = ALL.flatMap((f, i) => {
      const p = passFailures(fixtures, report, run.replies[2 + i]!, f, WASM32);
      console.log(`${WASM32}: ${f.name}: ${p.row?.what ?? 'no row'}`);
      return p.failures;
    });
    if (report['backend'] !== REFERENCE) failures.push(`the kit's report names backend ${show(report['backend'])}, not ${REFERENCE}`);
    if (report['target'] !== WASM32) failures.push(`the kit's report names target ${show(report['target'])}, not ${WASM32}`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
