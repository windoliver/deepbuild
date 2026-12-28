import { afterEach, expect, test } from 'vitest';
import { byId, cleanup, itemTask, listed, lockedFor, makeWorld, replyText, said, Session, settle, shown, startHub, stopHub } from '../322/helpers.ts';
import { CRITERIA, WORK_LINK, workDraft, workIssue } from '../322/work.ts';
import { heard, needBinaries, prCreate } from './world.ts';

const ID = '#322.91ab2030';

afterEach(cleanup);

test(`${ID} an unproven acceptance criterion keeps the PR at "Part of"`, async () => {
  needBinaries();
  const w = makeWorld({ drafts: [workDraft(7)], readings: [workIssue(7)] });
  const hub = await startHub(w);
  try {
    const s = new Session(w);
    heard(await s.start(), 'the session start');
    heard(await s.typed(`Fix ${WORK_LINK(7)} and open a pull request`), 'the prompt');
    const events = await settle(hub, (es) => { const ref = itemTask(es, s); return ref !== undefined && lockedFor(es, ref).length > 0; }, 120_000);
    const ref = itemTask(events, s);
    if (ref === undefined) throw Error(`BLOCKED: the prompt naming ${WORK_LINK(7)} opened no task under the session's thread: ${listed(events.filter((e) => e.kind === 'task.created'))}`);
    const lock = lockedFor(events, ref)[0];
    if (!lock) throw Error(`BLOCKED: the definition handed for item-7 never locked for ${ref}: ${listed(events.slice(-12))}`);
    const r2 = byId(lock, 'R2');
    if (!r2 || r2.check !== null) throw Error(`BLOCKED: the locked definition must hold R2 with no check, unproven: ${said(lock)}`);

    const closes = await s.bash(prCreate('Closes #7'));
    heard(closes.before, 'the PR saying Closes #7');
    expect(closes.allowed, `${ID}: with R2 ("${CRITERIA[1]}") unproven, a PR saying Closes #7 must be refused: ${shown(closes.before)}`).toBe(false);
    const why = replyText(closes.before);
    expect(why, `${ID}: the refusal must keep the PR at "Part of": ${why}`).toMatch(/part of/i);
    expect(/\bR2\b/.test(why) || why.includes(CRITERIA[1]), `${ID}: the refusal must name the unproven criterion "${CRITERIA[1]}" or its requirement R2: ${why}`).toBe(true);

    const partOf = await s.bash(prCreate(`Part of #7. Left: R1 (${CRITERIA[0]}); R2 (${CRITERIA[1]})`));
    heard(partOf.before, 'the PR saying Part of #7');
    expect(partOf.allowed, `${ID}: the PR saying Part of #7 and listing what is left must go ahead: ${shown(partOf.before)}`).toBe(true);
  } finally {
    await stopHub(hub);
  }
});
