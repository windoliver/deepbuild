import { expect, it } from 'vitest';
import { failingLines, hardLinksIn, isSuite, lintLane, listed, names, readReal, scratch, shown, suiteText } from './helpers.ts';

const HARD = 'tests/acceptance/99623401/helpers.ts';
const SYMBOLIC = 'tests/acceptance/99623402/helpers.ts';
const ABOUT = /execPath|hard[\s-]?link|linkSync/i;

it('#6234.7575e520 no suite in this checkout makes a hard link to process.execPath', () => {
  const found: string[] = [];
  for (const path of listed().filter(isSuite)) {
    let text: string;
    try { text = readReal(path); } catch { continue; }
    for (const at of hardLinksIn(text)) found.push(`${path}:${at}`);
  }
  expect(found, `#6234.7575e520 no suite makes a hard link to process.execPath; these lines do: ${found.join(', ')}`).toEqual([]);
}, 300_000);

it('#6234.7575e520 a lint in the lint lane names a planted suite that hard-links process.execPath, among a copy of the real tree, and names neither its symbolic-link twin nor a real suite', async () => {
  expect(hardLinksIn(suiteText('hard')), 'the planted suite is one this suite itself reads as a hard link').toEqual([8]);
  expect(hardLinksIn(suiteText('symbolic')), 'the planted twin makes a symbolic link only').toEqual([]);
  const copy = scratch({ [HARD]: suiteText('hard'), [SYMBOLIC]: suiteText('symbolic') });
  try {
    const runs = await lintLane(copy.root);
    expect(runs.length, 'the lint lane has node commands to run').toBeGreaterThan(0);
    const found = runs.filter((r) => names(r, HARD) && !names(r, SYMBOLIC));
    const loose = runs.filter((r) => names(r, SYMBOLIC));
    expect(found.map((r) => r.command), `#6234.7575e520 a lint in the lint lane fails and names ${HARD}, which hard-links process.execPath, and not ${SYMBOLIC}, which links it symbolically; lint lane commands run in a copy of the real tree with both planted: ${shown(runs)}; naming the symbolic one: ${loose.map((r) => `${r.command}: ${failingLines(r).filter((l) => l.includes(SYMBOLIC)).join(' | ').slice(0, 400)}`).join('; ') || 'none'}`).not.toEqual([]);
    const real = new Set(copy.real);
    const wrong = found.flatMap((r) => failingLines(r).filter((line) => ABOUT.test(line) && [...real].some((path) => line.includes(path))).map((line) => `${r.command}: ${line}`));
    expect(wrong, `#6234.7575e520 the lint that named the planted suite names no suite of the real tree for a link to process.execPath: ${wrong.join('\n').slice(0, 3000)}`).toEqual([]);
  } finally {
    copy.drop();
  }
}, 1_800_000);
