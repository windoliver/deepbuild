import { afterEach, describe, it } from 'vitest';
import {
  AC3, BEHAVIOR, BEHAVIOR_DRAFT, FIX, FLAG, Session, claimRecord, claimsOf, cleanup, entriesWith, lastPos, listed, lockedTask, must, plan, settle, type Ev,
} from '../324/helpers.ts';
import { expectThat, openApprovedRepo } from './world.ts';

afterEach(cleanup, 60_000);

const PLAN = plan({ files: ['src/auth.js', 'package.json'], parts: ['auth middleware'], dependencies: ['dayjs'] });
const NO_DEPENDENCIES = '"dependencies": {}';
const TWO_DEPENDENCIES = '"dependencies": {\n    "dayjs": "1.11.13",\n    "left-pad": "1.3.0"\n  }';
const PAD = 'module.exports = (subject, width) => String(subject).padStart(width);\n';
const namesPackage = (name: string) => (text: string): boolean => new RegExp(`(^|[^\\w-])${name}(?![\\w-])`).test(text);
const namesVendorFolder = (text: string): boolean => /(^|[^\w./-])vendor\/?(?![\w./-])/.test(text);

describe(`${AC3} a dependency or top-level folder added outside the plan is listed in the claim with where it came from`, () => {
  it(`${AC3} left-pad is listed with package.json or the Edit that added it, vendor with vendor/pad.js or the Write that made it, and dayjs, which the plan names, is not listed (redraft a)`, async () => {
    const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(PLAN)] });
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    await s.read('src/auth.js');
    const ref = await lockedTask(hub, s, BEHAVIOR, AC3);
    const since = await lastPos(hub);
    await s.edit(FIX.file, FIX.from, FIX.to);
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    await s.read('package.json');
    const edit = await s.edit('package.json', NO_DEPENDENCIES, TWO_DEPENDENCIES);
    const write = await s.write('vendor/pad.js', PAD);
    await s.stop('Expired tokens are now rejected, and the log line pads the subject.');

    const inClaim = (all: readonly Ev[]) => claimRecord(all, ref, since).map((e) => e.data);
    const dependency = (all: readonly Ev[]) => entriesWith(inClaim(all), namesPackage('left-pad'), ['package.json', edit]);
    const folder = (all: readonly Ev[]) => entriesWith(inClaim(all), namesVendorFolder, ['vendor/pad.js', write]);
    const events = await settle(hub, (all) => dependency(all).length > 0 && folder(all).length > 0, 90_000);
    must(claimsOf(events, ref, since).length > 0, `BLOCKED: ${AC3} the stop must make a claim for ${ref}`);
    const record = listed(claimRecord(events, ref, since));
    expectThat(dependency(events).length > 0, `${AC3} the claim lists left-pad, which the plan doesn't name, with package.json or the Edit ${edit}: ${record}`);
    expectThat(folder(events).length > 0, `${AC3} the claim lists the top-level folder vendor, which the plan doesn't name, with vendor/pad.js or the Write ${write}: ${record}`);
    const planned = entriesWith(inClaim(events), namesPackage('dayjs'), ['package.json', edit]);
    expectThat(planned.length === 0, `${AC3} the plan names dayjs, so the claim never lists it as outside the plan: ${JSON.stringify(planned).slice(0, 600)}`);
  }, 480_000);
});
