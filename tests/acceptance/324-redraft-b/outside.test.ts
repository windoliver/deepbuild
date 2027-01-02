import { afterEach, it } from 'vitest';
import { AC3, BEHAVIOR, BEHAVIOR_DRAFT, FIX, FLAG, Session, claimRecord, cleanup, entriesWith, lastPos, listed, lockedTask, plan } from '../324/helpers.ts';
import { expectThat, judgedWithPassingChecks, listsApart, openApprovedRepo } from './approved.ts';

afterEach(cleanup, 60_000);

const PLANNED = 'dayjs';
const UNPLANNED = 'left-pad';
const NO_DEPENDENCIES = '"dependencies": {}';
const BOTH_DEPENDENCIES = `"dependencies": {\n    "${PLANNED}": "1.11.13",\n    "${UNPLANNED}": "1.3.0"\n  }`;
const PAD_FILE = 'vendor/pad.js';
const PAD = 'module.exports = (subject, width) => String(subject).padStart(width);\n';
const namesUnplanned = (text: string): boolean => /(^|[^\w-])left-pad(?![\w-])/.test(text);
const namesFolder = (text: string): boolean => /(^|[^\w./-])vendor\/?(?![\w./-])/.test(text);

it(`${AC3} a dependency and a top-level folder the plan doesn't name are listed in the claim, ${UNPLANNED} with package.json and vendor with ${PAD_FILE}, apart from the planned ${PLANNED} (redraft b)`, async () => {
  const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(plan({ files: ['src/auth.js', 'package.json'], parts: ['auth middleware'], dependencies: [PLANNED] }))] });
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read('src/auth.js');
  const ref = await lockedTask(hub, s, BEHAVIOR, AC3);
  const since = await lastPos(hub);
  await s.edit(FIX.file, FIX.from, FIX.to);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  await s.read('package.json');
  const edited = await s.edit('package.json', NO_DEPENDENCIES, BOTH_DEPENDENCIES);
  const written = await s.write(PAD_FILE, PAD);

  await s.stop('Expired tokens are now rejected, and the log line pads the subject.');
  const record = claimRecord(await judgedWithPassingChecks(hub, w, ref, since, AC3), ref, since);
  const data = record.map((e) => e.data);
  expectThat(entriesWith(data, namesUnplanned, ['package.json', edited]).length > 0, `${AC3} the claim lists ${UNPLANNED} with where it came from, package.json or the Edit ${edited}: ${listed(record)}`);
  expectThat(listsApart(data, [UNPLANNED], [PLANNED]).length > 0, `${AC3} the plan names ${PLANNED}, so the claim lists ${UNPLANNED} without it: ${listed(record)}`);
  expectThat(entriesWith(data, namesFolder, [PAD_FILE, written]).length > 0, `${AC3} the claim lists the folder vendor with where it came from, ${PAD_FILE} or the Write ${written}: ${listed(record)}`);
}, 600_000);
