import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkIssues, errorsOf, importedRobot, inertiaFailures, prebuild, tensorInOurAxes } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const FILE = 'tilted-arm.urdf';
const UPPER = tensorInOurAxes({ ixx: 0.02, iyy: 0.03, izz: 0.04, ixy: 0.002, ixz: -0.003, iyz: 0.004, rpy: [0, 0, 0] });
const FORE = tensorInOurAxes({ ixx: 0.01, iyy: 0.02, izz: 0.025, ixy: 0, ixz: 0, iyz: 0, rpy: [0, 0, Math.PI / 6] });

describe(`${ID} urdf-import keeps a link's full inertia`, () => {
  it(`${ID} the link upper, with non-zero ixy, ixz and iyz, and the link fore, its <inertial> turned 30° about Z, keep their <inertia> as the full tensor in +Y-up axes, no dropped row names inertia, and the imported world passes the physics check`, () => {
    const imported = importedRobot(FILE);
    expect(imported.problem).toBe('');
    const droppedInertia = imported.dropped.filter((d) => d['element'] === 'inertia');
    const failures = [
      ...droppedInertia.map((d) => `the report drops the inertia of ${String(d['name'])}`),
      ...inertiaFailures(imported.world, 'upper', UPPER),
      ...inertiaFailures(imported.world, 'fore', FORE),
    ];
    const checked = checkIssues(imported.world);
    expect(checked.problem).toBe('');
    failures.push(...errorsOf(checked.issues).map((i) => `the physics check refuses the imported world: ${JSON.stringify(i)}`));
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
