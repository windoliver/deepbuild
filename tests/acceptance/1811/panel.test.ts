import { afterAll, describe, expect, it } from 'vitest';
import {
  AGENTS_PAGE, blocked, CHANGED, cleanup, FILE, GIVES_LENGTH, ID, lineName, LONG, LONG_CHARS, makeWorld, MIN, norm, PLANT, readToTheEnd, Replica, reviewOn, rowOf,
  SAYS_CUT, shownLines, WIDE, wordsNear, type Changed, type Drawn, type Snapshot,
} from './helpers.ts';

afterAll(cleanup, 5 * MIN);

const names = (lines: readonly Changed[]): string => lines.map((c) => `line ${c.line} "${norm(c.text).slice(0, 40)}"`).join(', ');

async function wholeRun(plant?: string): Promise<string[]> {
  const w = await makeWorld(WIDE);
  const lines = w.proposed.changed;
  if (lines.length !== CHANGED) blocked(`the fixture's diff of ${FILE} has ${lines.length} changed lines, not ${CHANGED}: ${w.proposed.diff.slice(0, 600)}`);
  const at = `the diff of ${FILE} in the review of the sync ${w.proposed.name}`;
  const r = await Replica.on(w, plant);
  try {
    const missing = await reviewOn(r, w);
    if (missing) return [missing];
    const first = await readToTheEnd(r, lines, { open: false, area: AGENTS_PAGE });
    if (first.shown.size === CHANGED) return [];
    if (!first.fold) return [`${at} stops at ${first.shown.size} of its ${CHANGED} changed lines with no last row saying how many more lines it leaves out`];
    const out: string[] = [];
    const left = CHANGED - first.shown.size;
    if (first.fold.more !== left) out.push(`${at} shows ${first.shown.size} of its ${CHANGED} changed lines and its last row says "${first.fold.words}", not ${left} more lines`);
    const below = [...shownLines(first.last, lines).entries()].filter(([, run]) => run.bounds[1]! > first.fold!.y);
    if (below.length) out.push(`${at}: the row "${first.fold.words}" isn't its last row; lines drawn below it: ${names(below.map(([i]) => lines[i - 1]!))}`);
    const opened = await readToTheEnd(r, lines, { open: true, area: AGENTS_PAGE, seen: new Set(first.shown) });
    const never = lines.filter((c) => !opened.shown.has(c.index));
    if (never.length) out.push(`${at}: a press on "${first.fold.words}" never shows ${never.length} of its lines: ${names(never)}`);
    return out;
  } finally {
    await r.stop();
  }
}

async function scrollToRow(r: Replica, c: Changed): Promise<{ s: Snapshot; row: Drawn | undefined }> {
  let s = (await r.look()).s;
  for (let turn = 0; turn < 12; turn++) {
    const row = rowOf(s, c);
    if (row) return { s, row };
    await r.scroll({ id: AGENTS_PAGE }, 200);
    await r.wait(300);
    s = (await r.look()).s;
  }
  return { s, row: undefined };
}

async function cutRun(plant?: string): Promise<{ failures: string[]; line: Changed }> {
  const w = await makeWorld(LONG);
  const line = w.proposed.changed.find((c) => c.text.length - 1 === LONG_CHARS) ?? blocked(`the fixture's diff of ${FILE} has no changed line ${LONG_CHARS} characters long: ${w.proposed.changed.map((c) => c.text.length - 1).join(', ')}`);
  const named = `${lineName(line)} ("${norm(line.text).slice(0, 30)}…", ${LONG_CHARS} characters)`;
  const r = await Replica.on(w, plant);
  try {
    const missing = await reviewOn(r, w);
    if (missing) return { failures: [missing], line };
    const { s, row } = await scrollToRow(r, line);
    if (!row) return { failures: [`the review of the sync ${w.proposed.name} draws no row of ${named}`], line };
    const near = wordsNear(s, row);
    const out: string[] = [];
    const drawn = `it draws ${row.cut ? 'its start and an ellipsis' : JSON.stringify(row.text.slice(-40))}, and beside it ${JSON.stringify(near.replace(row.text, '').slice(0, 200))}`;
    if (!SAYS_CUT.test(near)) out.push(`${named} doesn't say it's cut: ${drawn}`);
    if (!GIVES_LENGTH.test(near)) out.push(`${named} doesn't give its length: ${drawn}`);
    return { failures: out, line };
  } finally {
    await r.stop();
  }
}

describe(`AC1 ${ID.whole} a file's diff shows whole or says how many lines it leaves out`, () => {
  it(`AC1 ${ID.whole}: a fixture sync whose diff for ${FILE} has 40 changed lines shows all 40 on the Agents page's review, or a last row "32 more lines" that opens them`, async () => {
    expect(await wholeRun()).toEqual([]);
  }, 60 * MIN);

  it(`AC1 ${ID.whole} wrong program: a planted panel that stops at 8 with no "more lines" row fails, naming the file`, async () => {
    const failures = await wholeRun(PLANT.panelStopsAt8);
    expect(failures.find((f) => f.includes(`the diff of ${FILE}`) && f.includes('stops at')), `the planted panel (${PLANT.panelStopsAt8}) wasn't caught naming ${FILE}: ${failures.join(' | ')}`).toBeDefined();
  }, 60 * MIN);
});

describe(`AC2 ${ID.cut} a cut line says so and gives its length`, () => {
  it(`AC2 ${ID.cut}: a changed line 3,000 characters long says on the review that it's cut and gives its length`, async () => {
    expect((await cutRun()).failures).toEqual([]);
  }, 60 * MIN);

  it(`AC2 ${ID.cut} wrong program: a planted line that ends in an ellipsis alone fails, naming the line`, async () => {
    const { failures, line } = await cutRun(PLANT.lineEllipsisAlone);
    expect(failures.find((f) => f.includes(lineName(line)) && /doesn't (say it's cut|give its length)/.test(f)), `the planted line (${PLANT.lineEllipsisAlone}) wasn't caught naming ${lineName(line)}: ${failures.join(' | ')}`).toBeDefined();
  }, 60 * MIN);
});
