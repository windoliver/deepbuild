import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup as cleanup26, makeHome as makeBareHome } from '../26/helpers.ts';
import { cargoBuild, checkout, cleanup as cleanup668, deep, makeHome, type Ran } from '../668/helpers.ts';
import { blockedUnlessPlanted, doctorIn, promotedProgram, serviceCalls, useLauncher, writeService } from '../3596/helpers.ts';
import {
  AC3, LOGINCTL, ME, ON_LINUX, PLANT_LINGER_NEVER_CHECKED, PLANT_SETUP_SKIPS_LINGER, UNIT, aboutLingering, itemShown, itemsOf, lingering, loginctlCalls,
  namesUnit, standInLoginctl, type Linger,
} from './helpers.ts';

afterAll(async () => { await cleanup668(); await cleanup26(); }, 120_000);

interface Output { code: number | null; stdout: string; stderr: string }
const shownRan = (r: Output): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 2500))}, stderr ${JSON.stringify(r.stderr.slice(0, 1500))}`;

interface SetUp { setup: Ran; linger: Linger; launched: string[]; doctor: Ran }
async function setUpWith(plant?: string): Promise<SetUp> {
  await cargoBuild();
  const h = makeHome({ fast: true });
  useLauncher(h);
  const linger = standInLoginctl(h.bin, false);
  h.env[LOGINCTL] = linger.program;
  const repo = checkout(h);
  const setup = await deep(h, ['setup'], { cwd: repo.dir, env: { DEEP_HUB_PLANT: plant }, timeoutMs: 300_000 });
  if (plant) blockedUnlessPlanted(AC3, plant, setup);
  const doctor = await deep(h, ['doctor', '--json'], { cwd: repo.dir, timeoutMs: 600_000 });
  return { setup, linger, launched: serviceCalls(h), doctor };
}

function survivesLogoutProblems(s: SetUp): string[] {
  const problems: string[] = [];
  if (s.setup.code !== 0) problems.push(`${AC3} deep setup must finish on Linux: ${shownRan(s.setup)}`);
  if (!s.launched.some((c) => c.includes(UNIT))) problems.push(`${AC3} deep setup must hand ${UNIT} to the user's service manager: ${JSON.stringify(s.launched)}`);
  const enabled = loginctlCalls(s.linger).filter((c) => / enable-linger\b/.test(c));
  if (!enabled.length || !lingering(s.linger)) problems.push(`${AC3} deep setup left lingering off for ${ME}, so the hub's user service stops at logout: loginctl calls ${JSON.stringify(loginctlCalls(s.linger))}`);
  if (enabled.some((c) => c.split(/\s+/).length > 2 && !c.split(/\s+/).includes(ME))) problems.push(`${AC3} deep setup turned on lingering for another user than ${ME}: ${JSON.stringify(enabled)}`);
  const failed = itemsOf(s.doctor.stdout).filter((i) => i.level === 'fail' && aboutLingering(i));
  if (failed.length) problems.push(`${AC3} after deep setup turned lingering on, deep doctor must not fail on it: ${failed.map(itemShown).join('; ')}`);
  return problems;
}

interface Planted { without: Output; withLinger: Output }
async function doctorOnPlantedUnit(plant?: string): Promise<Planted> {
  const { tmp, home } = makeBareHome();
  writeService(home, promotedProgram(home));
  const linger = standInLoginctl(join(tmp, 'bin'), false);
  const env = { [LOGINCTL]: linger.program, PATH: `${linger.bin}:${process.env.PATH ?? '/usr/bin:/bin'}`, DEEP_HUB_PLANT: plant };
  const without = await doctorIn(home, tmp, env);
  if (plant) blockedUnlessPlanted(AC3, plant, without);
  standInLoginctl(linger.bin, true);
  const withLinger = await doctorIn(home, tmp, env);
  return { without, withLinger };
}

function plantedUnitProblems(p: Planted): string[] {
  const problems: string[] = [];
  const failed = itemsOf(p.without.stdout).filter((i) => i.level === 'fail' && aboutLingering(i));
  if (!failed.length) problems.push(`${AC3} deep doctor must fail on ${UNIT} with lingering off: ${shownRan(p.without)}`);
  else if (!failed.some(namesUnit)) problems.push(`${AC3} deep doctor's failure for lingering off must name ${UNIT}: ${failed.map(itemShown).join('; ')}`);
  if (p.without.code !== 1) problems.push(`${AC3} deep doctor must exit 1 with an item failed: ${shownRan(p.without)}`);
  const still = itemsOf(p.withLinger.stdout).filter((i) => i.level === 'fail' && aboutLingering(i));
  if (still.length) problems.push(`${AC3} with lingering on, deep doctor must not fail on it: ${still.map(itemShown).join('; ')}`);
  return problems;
}

describe.skipIf(!ON_LINUX)(`AC3 ${AC3} The hub survives logout on Linux, and \`deep doctor\` fails on a planted unit without lingering, naming it (Linux only: lingering is systemd's)`, () => {
  it(`AC3 ${AC3} deep setup on Linux hands ${UNIT} to the service manager and turns on lingering for the user through loginctl, so the service outlives logout, and deep doctor then reads it healthy`, async () => {
    expect(survivesLogoutProblems(await setUpWith())).toEqual([]);
  }, 1_800_000);

  it(`AC3 ${AC3} deep doctor --json fails an item naming ${UNIT} when lingering is off for a unit setup didn't write, exits 1, and fails nothing on lingering once it is on`, async () => {
    expect(plantedUnitProblems(await doctorOnPlantedUnit())).toEqual([]);
  }, 1_200_000);

  it(`AC3 ${AC3} (planted setup ${PLANT_SETUP_SKIPS_LINGER}) a setup that leaves lingering off fails the setup check, naming lingering`, async () => {
    const problems = survivesLogoutProblems(await setUpWith(PLANT_SETUP_SKIPS_LINGER));
    expect(problems.some((p) => p.includes('left lingering off')), `the check must fail on DEEP_HUB_PLANT=${PLANT_SETUP_SKIPS_LINGER}: ${JSON.stringify(problems)}`).toBe(true);
  }, 1_800_000);

  it(`AC3 ${AC3} (planted doctor ${PLANT_LINGER_NEVER_CHECKED}) a doctor that never reads lingering fails the doctor check, naming ${UNIT}`, async () => {
    const problems = plantedUnitProblems(await doctorOnPlantedUnit(PLANT_LINGER_NEVER_CHECKED));
    expect(problems.some((p) => p.includes(`must fail on ${UNIT} with lingering off`)), `the check must fail on DEEP_HUB_PLANT=${PLANT_LINGER_NEVER_CHECKED}: ${JSON.stringify(problems)}`).toBe(true);
  }, 1_200_000);
});
