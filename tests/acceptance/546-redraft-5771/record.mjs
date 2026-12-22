import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import {
  RECORDING, REPO, bakedFuels, budgetVerdicts, busiest, figureCeilingsWithRoomBetween, heaviestShareWithin, pieceOf, platform, sharesWith,
} from './driver.ts';

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--', 'crates'], { cwd: REPO, encoding: 'utf8' }).trim();
if (dirty) throw Error(`the checkout's crates differ from ${commit}; record from the base as it is:\n${dirty}`);

const ceilings = figureCeilingsWithRoomBetween();
const shares = sharesWith(heaviestShareWithin(Math.floor((ceilings.web + ceilings.app) / 2), ceilings.hz));
const piece = pieceOf(shares, ceilings.hz);
const [fuel] = bakedFuels([piece]);
const heavy = busiest(fuel);
if (!(heavy.fuel > ceilings.web && heavy.fuel <= ceilings.app)) throw Error(`the busiest step's ${heavy.fuel} fuel isn't between ${ceilings.web} and ${ceilings.app}`);
const [both] = budgetVerdicts(piece, [['app', 'web']]);
if (both.verdict !== 'FAIL' || both.failures.length !== 1) throw Error(`logic.budget on [app, web] reads ${both.verdict} with ${both.failures.length} failures; nothing recorded: ${JSON.stringify(both.raw).slice(0, 900)}`);
const recorded = {
  made_by: 'node tests/acceptance/546-redraft-5771/record.mjs, on the debug deep-logic and deep-show built at commit',
  commit, platform: platform(), hz: ceilings.hz, ceilings: { app: ceilings.app, web: ceilings.web }, shares, fuel, failures: both.failures,
};
writeFileSync(RECORDING, `${JSON.stringify(recorded, null, 2)}\n`);
console.log(`wrote ${RECORDING}: ${JSON.stringify(recorded)}`);
