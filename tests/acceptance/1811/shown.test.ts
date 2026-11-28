import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cleanup, driveBin, FILE, foldOf, GIVES_LENGTH, ID, inconclusive, LONG, LONG_CHARS, makeWorld, MIN, Replica, reviewOn, rowOf, SAYS_CUT, screensDir,
  sha256, shownLines, SUITE, WIDE, wordsNear,
} from './helpers.ts';

afterAll(cleanup, 5 * MIN);

const PICTURES = ['folded.png', 'opened.png', 'cut-line.png'];
interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));

async function foldedAndOpened(out: string): Promise<string[]> {
  const w = await makeWorld(WIDE);
  const r = await Replica.on(w);
  try {
    const missing = await reviewOn(r, w);
    if (missing) return [missing];
    let { s } = await r.look();
    const fold = foldOf(s);
    if (!fold) return [`the review of ${FILE} draws no row saying how many more lines it leaves out, so it can't be pictured folded`];
    const before = shownLines(s, w.proposed.changed).size;
    await r.screenshot(join(out, 'folded.png'));
    await r.press(fold.locator, `a press on "${fold.words}"`);
    await r.wait(500);
    s = (await r.look()).s;
    if (shownLines(s, w.proposed.changed).size <= before) return [`a press on "${fold.words}" shows no more lines of ${FILE}, so it can't be pictured opened`];
    await r.screenshot(join(out, 'opened.png'));
    return [];
  } finally {
    await r.stop();
  }
}

async function cutLine(out: string): Promise<string[]> {
  const w = await makeWorld(LONG);
  const line = w.proposed.changed.find((c) => c.text.length - 1 === LONG_CHARS);
  if (!line) return [`the fixture's diff has no line ${LONG_CHARS} characters long`];
  const r = await Replica.on(w);
  try {
    const missing = await reviewOn(r, w);
    if (missing) return [missing];
    const { s } = await r.look();
    const row = rowOf(s, line);
    if (!row) return [`the review draws no row of the ${LONG_CHARS}-character line`];
    const near = wordsNear(s, row);
    if (!SAYS_CUT.test(near) || !GIVES_LENGTH.test(near)) return [`the ${LONG_CHARS}-character line doesn't say it's cut and give its length, so it can't be pictured`];
    await r.screenshot(join(out, 'cut-line.png'));
    return [];
  } finally {
    await r.stop();
  }
}

describe(`AC4 ${ID.shown} shown to you`, () => {
  it(`AC4 ${ID.shown}: the check run takes a sync's diff with a long file folded and opened, and a cut line, from the app's views at the reference window, and reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right`, async () => {
    const out = screensDir();
    const app = sha256(readFileSync(await driveBin(false)));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    const files = (): Record<string, string> => Object.fromEntries([...PICTURES, 'run.json'].filter((f) => existsSync(join(out, f))).map((f) => [f, sha256(readFileSync(join(out, f)))]));
    const runFile = join(out, 'run.json');
    const kept = existsSync(runFile) && (JSON.parse(readFileSync(runFile, 'utf8')) as { app?: string }).app === app && sorted(files()) === sorted(taste.files ?? {});
    if (!kept) {
      expect([...await foldedAndOpened(out), ...await cutLine(out)], 'each state is on the window\'s tree before its picture is taken').toEqual([]);
      writeFileSync(runFile, `${JSON.stringify({ issue: 1811, criterion: 'AC4', app })}\n`);
    }
    const got = files();
    expect(Object.keys(got).sort(), `the run wrote every picture to ${out} (there: ${readdirSync(out).join(', ')})`).toEqual([...PICTURES, 'run.json'].sort());
    console.log(`AC4: pictures from this run in ${out}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
    if (taste.verdict === null || taste.verdict === undefined) inconclusive('AC4: no taste call is recorded for these pictures (TASTE.json holds none)');
    if (!taste.who || !taste.when) inconclusive('AC4: the taste call names no one or no time');
    if (sorted(taste.files ?? {}) !== sorted(got)) inconclusive('AC4: the recorded taste call was made on other pictures than this run\'s');
    expect(taste.verdict, `the recorded taste call says they don't look right: ${taste.note ?? ''}`).toBe('looks_right');
  }, 120 * MIN);
});
