import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, makeHome } from '../26/helpers.ts';
import {
  AC4, CANVAS_TARGET, PLANT_SERVICE, blockedUnlessHelpLists, blockedUnlessPlanted, canvasTarget, checkoutProgram, doctorIn, fixCommandProblems, helpIn, itemShown, promotedProgram,
  serviceItem, shown, writeService, type Ran,
} from './helpers.ts';

afterAll(cleanup, 60_000);

interface Reading { beside: Ran; planted: Ran; promoted: Ran; listed: Map<string, Set<string>> }
let made: Promise<Reading> | undefined;
const reading = (): Promise<Reading> => (made ??= read());

async function read(): Promise<Reading> {
  const { tmp, home } = makeHome();
  const env = { [CANVAS_TARGET]: canvasTarget(tmp, []) };
  const promotedBuild = promotedProgram(home);
  writeService(home, checkoutProgram(join(tmp, 'src', 'deepbuild'), home));
  const beside = await doctorIn(home, tmp, env);
  const planted = await doctorIn(home, tmp, { ...env, DEEP_HUB_PLANT: PLANT_SERVICE });
  writeService(home, promotedBuild);
  const promoted = await doctorIn(home, tmp, env);
  return { beside, planted, promoted, listed: blockedUnlessHelpLists(AC4, await helpIn(home, tmp)) };
}

function besideProblems(r: Ran, listed: Map<string, Set<string>>): string[] {
  const { item, problems } = serviceItem(AC4, r);
  if (!item) return problems;
  if (item.level !== 'fail') problems.push(`${AC4} with a promoted build at ~/.deepbuild/versions/current that the login service doesn't run, hub.service must fail: ${itemShown(item)}`);
  return [...problems, ...fixCommandProblems(AC4, item, listed)];
}

describe(`AC4 ${AC4} With a promoted build at \`~/.deepbuild/versions/current\` that the login service doesn't run, \`hub.service\` fails, and its fix names a command \`deep --help\` lists. A service that runs the promoted build passes. A planted doctor whose item never fails fails this test`, () => {
  it(`AC4 ${AC4} with a promoted build at ~/.deepbuild/versions/current, deep doctor --json fails hub.service for a login service that runs a checkout's CLI, with a fix that names only commands deep --help lists, and reads it ok for a service that runs ~/.deepbuild/versions/current/bin/deep`, async () => {
    const r = await reading();
    const problems = besideProblems(r.beside, r.listed);
    const { item, problems: listing } = serviceItem(AC4, r.promoted);
    problems.push(...listing);
    if (item && item.level !== 'ok') problems.push(`${AC4} a login service that runs the promoted build, ~/.deepbuild/versions/current/bin/deep, must pass hub.service: ${itemShown(item)}`);
    expect(problems, `${AC4} hub.service once a build is promoted: ${shown(r.beside)}`).toEqual([]);
  }, 900_000);

  it(`AC4 ${AC4} (planted doctor ${PLANT_SERVICE}) a doctor whose hub.service never fails fails the same check, naming hub.service`, async () => {
    const r = await reading();
    blockedUnlessPlanted(AC4, PLANT_SERVICE, r.planted);
    expect(besideProblems(r.planted, r.listed).some((p) => p.startsWith(AC4) && p.includes('hub.service must fail')), `${AC4} the check must fail on DEEP_HUB_PLANT=${PLANT_SERVICE}, naming hub.service: ${shown(r.planted)}`).toBe(true);
  }, 900_000);
});
