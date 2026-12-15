import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, PLAIN_BUILD, PLANTED_BUILD, PLANTED_FEATURE, PLANTED_FUNCTION, cargoBuild, repoRulesPhysicsBuildLines, requireWindows } from './helpers.ts';

let plantedBuilt = false;
afterAll(() => { if (plantedBuilt) cargoBuild(PLAIN_BUILD); }, 120 * MINUTE);

describe(`${AC1} On Windows, scripts/repo-rules.mjs's physics-build check reads the built deep-physics.exe's imports`, () => {
  it(`${AC1} after cargo build --locked --bin deep-physics, node scripts/repo-rules.mjs reads the built deep-physics.exe and its one physics-build line passes`, () => {
    requireWindows();
    cargoBuild(PLAIN_BUILD);
    const reading = repoRulesPhysicsBuildLines();
    expect(reading.lines, reading.shown).toEqual([expect.stringMatching(/^PASS physics-build: .*deep-physics\.exe\b/)]);
  }, 120 * MINUTE);

  it(`${AC1} a planted build whose step calls f32::sin by method (--features ${PLANTED_FEATURE}) takes ${PLANTED_FUNCTION} from the system's library and fails the physics-build check, on a FAIL line naming ${PLANTED_FUNCTION}`, () => {
    requireWindows();
    plantedBuilt = true;
    cargoBuild(PLANTED_BUILD);
    const reading = repoRulesPhysicsBuildLines();
    expect(reading.lines.filter((line) => !line.startsWith('FAIL physics-build: ')), reading.shown).toEqual([]);
    expect(reading.lines, reading.shown).toContainEqual(expect.stringMatching(new RegExp(`^FAIL physics-build: ${PLANTED_FUNCTION}: `)));
  }, 120 * MINUTE);
});
