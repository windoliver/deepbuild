import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, makeHome } from '../26/helpers.ts';
import {
  AC3, CANVAS_TARGET, CHECKOUT_WORDS, blockedUnlessHelpLists, canvasTarget, checkoutProgram, doctorIn, everPromoted, fixCommandProblems, helpIn, itemShown, serviceItem, shown,
  writeService,
} from './helpers.ts';

afterAll(cleanup, 60_000);

describe(`AC3 ${AC3} With no build ever promoted, \`hub.service\` for a login service that runs a checkout's program is at level \`warn\` and says "the hub runs from this checkout; moving or deleting the folder stops it". Its fix names a command \`deep --help\` lists and none it doesn't. The merge base fails the item and names \`deep hub promote\``, () => {
  it(`AC3 ${AC3} with no ~/.deepbuild/versions and a login service that runs a checkout's CLI through Node, deep doctor --json reads hub.service at level warn, saying "${CHECKOUT_WORDS}", and every command its fix names is one deep --help lists`, async () => {
    const { tmp, home } = makeHome();
    writeService(home, checkoutProgram(join(tmp, 'src', 'deepbuild'), home));
    if (everPromoted(home)) throw Error(`${AC3} BLOCKED: the home must hold no promoted build before the doctor reads it`);
    const doctor = await doctorIn(home, tmp, { [CANVAS_TARGET]: canvasTarget(tmp, []) });
    const listed = blockedUnlessHelpLists(AC3, await helpIn(home, tmp));
    const { item, problems } = serviceItem(AC3, doctor);
    if (item) {
      if (item.level !== 'warn') problems.push(`${AC3} with no build ever promoted, hub.service for a service that runs a checkout's program must be at level warn: ${itemShown(item)}`);
      if (!item.evidence.includes(CHECKOUT_WORDS)) problems.push(`${AC3} hub.service must say "${CHECKOUT_WORDS}": ${itemShown(item)}`);
      problems.push(...fixCommandProblems(AC3, item, listed));
    }
    expect(problems, `${AC3} hub.service with no build ever promoted: ${shown(doctor)}`).toEqual([]);
  }, 900_000);
});
