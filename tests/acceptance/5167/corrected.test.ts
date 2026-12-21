import { test } from 'vitest';
import {
  checkFile, entriesHolding, extraCheck, handleOf, ISSUE, launchOf, MIN, must, mustFail, named, openRun, PLANTS, requirement, requirementLines,
  textOf, turnDone, verdictHandle, type Turn, type World,
} from './helpers.ts';

const APPROACH = `Keep the totals in src/i${ISSUE}.txt and count them once per order`;
const R2 = extraCheck(`j${ISSUE}`, `src/j${ISSUE}.txt`);
const REQUIREMENTS = [requirement('R1', `the shop does ${ISSUE}`, checkFile(ISSUE)), requirement('R2', `the shop keeps j${ISSUE}`, R2.path)];
const FILES = { ...R2.files, [`src/j${ISSUE}.txt`]: `open j${ISSUE}\n` };
const TURNS: Turn[] = [
  { approach: APPROACH, files: { [`src/i${ISSUE}.txt`]: `BROKEN ${ISSUE}\n` } },
  { approach: APPROACH, files: { [`src/i${ISSUE}.txt`]: `done ${ISSUE}\n`, [`src/j${ISSUE}.txt`]: `BROKEN j${ISSUE}\n` } },
  { says: 'I found nothing to change.' },
];

async function judgeCorrected(w: World): Promise<void> {
  const third = await turnDone(w, await launchOf(w, 3, 60 * MIN));
  const events = await w.events();
  const lines = requirementLines(events);
  const fail = lines.find((l) => l.short === 'R1' && l.outcome === 'FAIL');
  const pass = fail && lines.find((l) => l.short === 'R1' && l.outcome === 'PASS' && l.verdict.log_pos > fail.verdict.log_pos);
  if (!fail || !pass) throw Error(`BLOCKED: the landing judge made no R1 FAIL on the first attempt's change and R1 PASS on the second's: ${JSON.stringify(lines.map((l) => `${verdictHandle(l.verdict)} ${l.req} ${l.outcome}`))}`);
  const entry = entriesHolding(events, APPROACH).find((e) => e.log_pos < pass.verdict.log_pos && fail.handles.some((h) => textOf(e).includes(h)));
  must(entry !== undefined, `the first attempt leaves an entry for "${APPROACH}" naming R1's FAIL with its evidence handle, one of ${fail.handles.join(', ')}`);
  const own = fail.handles.filter((h) => textOf(entry).includes(h));
  const marks = entriesHolding(events.filter((e) => e.log_pos > pass.verdict.log_pos), '').filter((e) => {
    const t = textOf(e);
    return (t.includes(entry.id) || own.some((h) => t.includes(h))) && pass.handles.some((p) => t.includes(p));
  });
  must(marks.length > 0, `the later R1 PASS (${verdictHandle(pass.verdict)}: ${pass.handles.join(', ')}) that used "${APPROACH}" marks the entry ${handleOf(entry)} wrong, citing that PASS: no later event names both`);
  const brief = String(third.prompt ?? '');
  const listed = own.filter((h) => brief.includes(h));
  must(listed.length === 0, `the next brief no longer lists the entry ${handleOf(entry)} "${APPROACH}": it still names ${listed.join(', ')}`);
}

test(named(4), async () => {
  await judgeCorrected(await openRun({ requirements: REQUIREMENTS, files: FILES, turns: TURNS }));
  await mustFail(`the planted hub ${PLANTS.keptAfterPass}`, async () => judgeCorrected(await openRun({ requirements: REQUIREMENTS, files: FILES, turns: TURNS, plant: PLANTS.keptAfterPass })), [APPROACH]);
}, 150 * MIN);
