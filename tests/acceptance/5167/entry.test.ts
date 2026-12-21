import { test } from 'vitest';
import {
  checkFile, entriesHolding, handleOf, ISSUE, launchOf, MIN, must, mustFail, named, namesLine, openRun, PLANTS, requirement, requirementLines,
  textOf, turnDone, underReportHeading, verdictHandle, type Ev, type Turn,
} from './helpers.ts';

const APPROACH = `Cache the totals in src/i${ISSUE}.txt, which passes R1 and adds R2: totals stay cached`;
const TURNS: Turn[] = [
  { approach: APPROACH, files: { [`src/i${ISSUE}.txt`]: `BROKEN ${ISSUE}\n` }, says: 'Done: R1 passes now and R2 holds.' },
  { says: 'I found nothing to change.' },
];
const REQUIREMENTS = [requirement('R1', `the shop does ${ISSUE}`, checkFile(ISSUE))];

interface Seen { events: Ev[]; brief: string }
const worlds = new Map<string, Promise<Seen>>();
async function see(plant: string): Promise<Seen> {
  const w = await openRun({ requirements: REQUIREMENTS, turns: TURNS, ...(plant ? { plant } : {}) });
  await launchOf(w, 1);
  const second = await turnDone(w, await launchOf(w, 2, 40 * MIN));
  return { events: await w.events(), brief: String(second.prompt ?? '') };
}
const seen = (plant = ''): Promise<Seen> => {
  if (!worlds.has(plant)) worlds.set(plant, see(plant));
  return worlds.get(plant)!;
};

function failedLine(s: Seen) {
  const fail = requirementLines(s.events).find((l) => l.short === 'R1' && l.outcome === 'FAIL');
  if (!fail) throw Error(`BLOCKED: the landing judge made no R1 FAIL on the first attempt's change: verdicts ${JSON.stringify(requirementLines(s.events).map((l) => `${l.req} ${l.outcome}`))}`);
  return fail;
}

function judgeEntry(s: Seen): void {
  const fail = failedLine(s);
  const holding = entriesHolding(s.events, APPROACH);
  const naming = holding.filter((e) => namesLine(textOf(e), fail));
  must(naming.length > 0, `the replaced attempt leaves an entry holding its approach "${APPROACH}" and naming its verdict line ${fail.req} FAIL (${verdictHandle(fail.verdict)}); events holding the approach: ${holding.map((e) => `${handleOf(e)} ${textOf(e).slice(0, 400)}`).join(' | ') || 'none'}`);
  const same = naming.filter((e) => e.kind === naming[0]!.kind);
  must(same.length === 1, `one entry for "${APPROACH}", not ${same.length}: ${same.map(handleOf).join(', ')}`);
  const entry = naming[0]!;
  const handles = fail.handles.filter((h) => textOf(entry).includes(h));
  must(handles.length > 0, `the entry ${handleOf(entry)} for "${APPROACH}" names R1's evidence handle, one of ${fail.handles.join(', ')}: ${textOf(entry).slice(0, 1500)}`);
  must(s.brief.includes(APPROACH) && handles.some((h) => s.brief.includes(h)), `the next attempt's brief holds the entry "${APPROACH}" with its evidence handle (${handles.join(', ')}): ${JSON.stringify(s.brief.slice(0, 3000))}`);
}

function judgeReport(s: Seen): void {
  failedLine(s);
  const { found, bare } = underReportHeading(s.brief, APPROACH);
  must(found > 0, `the agent's line "${APPROACH}" appears in the next attempt's brief: ${JSON.stringify(s.brief.slice(0, 3000))}`);
  must(bare.length === 0, `the agent's line "${APPROACH}" appears only under a heading marking it as Claude Code's report: ${bare.join('; ')}`);
  const lines = requirementLines(s.events);
  const added = [...new Set(lines.filter((l) => l.short !== 'R1').map((l) => l.req))];
  must(added.length === 0, `no requirement is set from "${APPROACH}": the verdicts name ${added.join(', ')}`);
  const defined = s.events.filter((e) => /^(definition|requirement|spec)\b/.test(e.kind) && textOf(e).includes(APPROACH));
  must(defined.length === 0, `no requirement is set from "${APPROACH}": ${defined.map(handleOf).join(', ')} hold it`);
  const passed = lines.filter((l) => l.short === 'R1' && l.outcome === 'PASS');
  must(passed.length === 0, `no verdict is set from "${APPROACH}": no change made R1 pass, yet ${passed.map((l) => verdictHandle(l.verdict)).join(', ')} give it PASS`);
}

test(named(1), async () => {
  judgeEntry(await seen());
  await mustFail(`the planted hub ${PLANTS.dropsHandles}`, async () => judgeEntry(await seen(PLANTS.dropsHandles)), [APPROACH]);
}, 150 * MIN);

test(named(3), async () => {
  judgeReport(await seen());
  await mustFail(`the planted hub ${PLANTS.approachAsFact}`, async () => judgeReport(await seen(PLANTS.approachAsFact)), [APPROACH]);
}, 150 * MIN);
