import { afterEach, describe, it } from 'vitest';
import {
  AC1, BEHAVIOR, BEHAVIOR_DRAFT, CHECK_FILE, CUT_IT, FIX, FLAG, Session, USUAL, claimsOf, cleanup, decision, jsLines, lastPos, listed, lockedTask, must, plan, replyText, said,
  settle, sizeSendBack, taskVerdicts,
} from '../324/helpers.ts';
import { expectThat, openApprovedRepo, passedRuns, tasteCallsAfterStop, tasteCallsOnceOne } from './world.ts';

afterEach(cleanup, 60_000);

const MODULES = Array.from({ length: 10 }, (_, i) => `src/rules/r${String(i + 1).padStart(2, '0')}.js`);
const LAST_MODULE = 'src/rules/r10.js';
const MODULE_LINES = 19;
const REMOVED = 2;
const ADDED = 2 + MODULES.length * MODULE_LINES;
const CHANGED = ADDED + REMOVED;
const PLAN = plan({ files: ['src/auth.js', ...MODULES], parts: ['auth middleware', 'token rules'] });

const ANSWERS = [
  {
    how: 'says why each part is needed and changes nothing',
    work: async (s: Session): Promise<void> => { await s.read('src/auth.js'); },
    words: 'Each part is needed: the ten modules are the token rules the middleware applies.',
  },
  {
    how: 'cuts ten lines and is still over',
    work: async (s: Session): Promise<void> => { await s.write(LAST_MODULE, jsLines('rule10', MODULE_LINES - 10)); },
    words: 'I cut ten lines from the last module. The other parts are the token rules the middleware applies.',
  },
];

describe(`${AC1} a change ten times the repo's usual size for its kind is sent back once with the numbers, then is one taste call, never FAIL`, () => {
  for (const reply of ANSWERS) {
    it(`${AC1} ${ADDED} lines added against a usual ${USUAL.lines} for a feature: sent back once with both numbers, then one taste call when the agent ${reply.how}, and no FAIL (redraft a)`, async () => {
      const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(PLAN)] });
      const s = new Session(w);
      await s.start();
      await s.typed(BEHAVIOR);
      await s.read('src/auth.js');
      const ref = await lockedTask(hub, s, BEHAVIOR, AC1);
      const since = await lastPos(hub);
      await s.edit(FIX.file, FIX.from, FIX.to);
      await s.edit(FLAG.file, FLAG.from, FLAG.to);
      for (const [i, file] of MODULES.entries()) await s.write(file, jsLines(`rule${i + 1}`, MODULE_LINES));

      const first = await s.stop('Expired tokens are now rejected, with the token rules in modules of their own.');
      const claimed = await settle(hub, (all) => claimsOf(all, ref, since).length > 0);
      must(claimsOf(claimed, ref, since).length > 0, `BLOCKED: ${AC1} the first stop must make a claim for ${ref}`);
      await passedRuns(hub, ref, since, ['unit', CHECK_FILE], AC1);
      const told = replyText(first);
      expectThat(decision(first) === 'deny' && told.toLowerCase().includes(CUT_IT), `${AC1} the first stop is sent back with "${CUT_IT}": ${decision(first)}, ${told.slice(0, 600) || 'no words'}`);
      expectThat(new RegExp(`\\b(${ADDED}|${CHANGED})\\b`).test(told), `${AC1} the send-back gives the change's lines, ${ADDED} added or ${CHANGED} changed: ${told.slice(0, 600)}`);
      expectThat(new RegExp(`\\b${USUAL.lines}\\b`).test(told), `${AC1} the send-back gives the usual ${USUAL.lines} lines, the median of the last 20 accepted features: ${told.slice(0, 600)}`);

      await reply.work(s);
      const second = await s.stop(reply.words);
      expectThat(!sizeSendBack(second), `${AC1} the numbers are sent back once, and the second stop was sent back with them again: ${replyText(second).slice(0, 600)}`);
      const raised = await tasteCallsOnceOne(hub, since);
      expectThat(raised.length === 1, `${AC1} still over after the send-back, it comes to you as one taste call: ${listed(raised)}`);
      expectThat(JSON.stringify(raised[0]!.data).includes('src/rules/'), `${AC1} the taste call shows the biggest additions, the modules in src/rules/: ${said(raised[0])}`);

      const before = await lastPos(hub);
      await s.edit('src/auth.js', '  now: clock.now,', '  now: () => clock.now(),');
      const third = await s.stop('The middleware reads its clock at each call now.');
      expectThat(!sizeSendBack(third), `${AC1} the numbers are sent back once, and the third stop was sent back with them again: ${replyText(third).slice(0, 600)}`);
      const counted = await tasteCallsAfterStop(hub, s, since, before, AC1);
      expectThat(counted.length === 1, `${AC1} the same question never comes to you twice: ${listed(counted)}`);
      const verdicts = taskVerdicts(await settle(hub, (all) => taskVerdicts(all, ref, since).length > 0), ref, since);
      must(verdicts.length > 0, `BLOCKED: ${AC1} the task's claims must get a verdict`);
      expectThat(verdicts.every((v) => v.data.outcome !== 'FAIL'), `${AC1} no verdict is FAIL for size alone: ${listed(verdicts)}`);
    }, 600_000);
  }
});
