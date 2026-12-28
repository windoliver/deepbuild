import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BUDGET_MS, BUSY, cleanup, copyText, FIXTURES, findingsOf, findingsUnder, ID, inconclusive, isPng, MIN, MOVES, ONE_LOOK, PLANT, readBusy, readJson,
  REPO, runQuietCheck, SAFETY, said, sha256File, SUBTITLE, SUITE, tail, tempDir, THEMES, timingProblem, untitledSession, UNTITLED, WINDOWS, withRows,
  type BusyRead, type Checked, type Move, type Report, type SafetyRow, type Taste,
} from './helpers.ts';

afterAll(cleanup, 60_000);

const OUT = process.env.DA1464_SCREENS ?? join(tempDir(), 'quiet');
let clean: Promise<Checked> | undefined;
const cleanRun = (): Promise<Checked> => (clean ??= (mkdirSync(OUT, { recursive: true }), runQuietCheck({ args: ['--out', OUT] })));
let busy: Promise<BusyRead> | undefined;
const busyRead = (session: string): Promise<BusyRead> => (busy ??= readBusy(session));

async function plantedRun(plant: string, args: string[] = []): Promise<Checked> {
  const before = await cleanRun();
  expect(before.status, `the clean check passes first, so a plant can be told from it: ${tail(before)}`).toBe(0);
  return runQuietCheck({ plant, args: [...ONE_LOOK, ...args] });
}

function failsUnder(run: Checked, rule: string, ...named: string[]): void {
  expect(run.status, `the planted check exits 1: ${tail(run)}`).toBe(1);
  const lines = findingsUnder(run.out, rule).filter((line) => named.every((n) => line.includes(n)));
  expect(lines, `a finding under rule ${rule} names ${said(named)}: ${tail(run)}`).not.toEqual([]);
}

describe(`AC1 ${ID.subtitle} a planted subtitle fails rule 8 unless on the safety list`, () => {
  it(`AC1 wrong program: a subtitle under the session page's title (${PLANT.subtitle}) fails, naming the string, the page and rule 8`, async () => {
    failsUnder(await plantedRun(PLANT.subtitle), '8', SUBTITLE, 'page session/');
  }, 60 * MIN);

  it(`AC1 the same subtitle passes once its words are a row of the safety list`, async () => {
    const safety = withRows<SafetyRow>(SAFETY, [{ string: SUBTITLE, issue: '#1464' }]);
    const run = await plantedRun(PLANT.subtitle, ['--safety', safety]);
    expect(run.status, `the subtitle on the safety list passes: ${tail(run)}`).toBe(0);
  }, 60 * MIN);
});

describe(`AC2 ${ID.planted} a fourth size, a second accent, a row's border, a status-colored title and a phrase three times each fail`, () => {
  const cases: [string, string][] = [
    [PLANT.fourthSize, '4'],
    [PLANT.secondAccent, '5'],
    [PLANT.rowBorder, '7'],
    [PLANT.titleStatusColor, '5'],
    [PLANT.phraseThrice, '9'],
  ];
  for (const [plant, rule] of cases) {
    it(`AC2 wrong program: ${plant} fails, naming rule ${rule}`, async () => {
      failsUnder(await plantedRun(plant), rule);
    }, 60 * MIN);
  }
});

describe(`AC3 ${ID.safety} a card missing its evidence or hold-still note fails, naming the safety row`, () => {
  const evidence = copyText('card.evidence');
  const holdStill = copyText('arming.hold_still');

  it('AC3 the safety list holds the card\'s evidence and hold-still note, each row a string and the issue that requires it', () => {
    const rows = readJson<SafetyRow[]>(SAFETY);
    expect(rows.filter((r) => typeof r.string !== 'string' || !/^#\d+$/.test(String(r.issue))), 'every row is a string and an issue').toEqual([]);
    expect(rows.map((r) => r.string), 'the safety list holds both card rows').toEqual(expect.arrayContaining([evidence, holdStill]));
  });

  it(`AC3 wrong programs: a card with no evidence (${PLANT.noEvidence}) and one with no hold-still note (${PLANT.noHoldStill}) each fail, naming the row`, async () => {
    failsUnder(await plantedRun(PLANT.noEvidence), 'safety', evidence);
    failsUnder(await plantedRun(PLANT.noHoldStill), 'safety', holdStill);
  }, 60 * MIN);
});

describe(`AC4 ${ID.names} a row's accessible name that leaves the tree fails unless its move is recorded`, () => {
  it(`AC4 wrong program: rows that drop their names (${PLANT.dropsName}) fail naming the name, and pass with each move recorded`, async () => {
    const session = untitledSession();
    expect(session, `${BUSY} holds an untitled session ${UNTITLED}…`).toBeDefined();
    const { rowNames, keptName } = await busyRead(session!);
    expect(rowNames, 'the busy fixture\'s list names its session rows').not.toEqual([]);
    expect(keptName, 'the list or a heading keeps a name to move to').toBeDefined();
    const dropped = await plantedRun(PLANT.dropsName);
    expect(dropped.status, tail(dropped)).toBe(1);
    expect(findingsUnder(dropped.out, 'names').filter((line) => rowNames.some((n) => line.includes(n))), `a finding under rule names names a dropped row name of ${said(rowNames)}: ${tail(dropped)}`).not.toEqual([]);
    const moves = withRows<Move>(MOVES, rowNames.map((from) => ({ from, to: keptName!, by: '#1464' })));
    const moved = await plantedRun(PLANT.dropsName, ['--moves', moves]);
    expect(moved.status, `the same change with its moves recorded passes: ${tail(moved)}`).toBe(0);
  }, 60 * MIN);
});

describe(`AC5 ${ID.hubStopped} with the hub stopped, a page that reads empty or counts 0 fails, naming the page`, () => {
  for (const plant of [PLANT.calmWhileDown, PLANT.countsZero]) {
    it(`AC5 wrong program: ${plant} fails on the hub-stopped fixture, naming the page and rule 11`, async () => {
      const run = await plantedRun(plant);
      expect(run.status, tail(run)).toBe(1);
      expect(findingsUnder(run.out, '11').filter((line) => /^hub stopped · page \S+ · /.test(line)), `a hub-stopped finding under rule 11 names its page: ${tail(run)}`).not.toEqual([]);
    }, 60 * MIN);
  }
});

describe(`AC6 ${ID.strip} a page that adds a status strip fails, naming the new surface`, () => {
  it(`AC6 wrong program: the busy session page with a status strip (${PLANT.statusStrip}) fails, naming status-strip`, async () => {
    const run = await plantedRun(PLANT.statusStrip);
    expect(run.status, tail(run)).toBe(1);
    expect(findingsOf(run.out).filter((line) => line.startsWith('busy · page ') && line.includes('status-strip')), `a busy finding names status-strip: ${tail(run)}`).not.toEqual([]);
  }, 60 * MIN);
});

describe(`AC7 ${ID.speed} the check runs in the lint lane, under 60 s, on replica pictures with no model`, () => {
  it('AC7 the lint lane runs scripts/quiet-check.mjs', async () => {
    const { checks } = (await import(join(REPO, 'scripts/lanes.mjs'))) as { checks: { name: string; commands: string[][] }[] };
    const lint = checks.find((c) => c.name === 'lint');
    expect(lint?.commands.some((c) => c.includes('scripts/quiet-check.mjs')), 'the lint lane lists the quiet check').toBe(true);
  });

  it(`AC7 the shipped pages pass on all four fixtures at both windows in light and dark, with no model reachable, under ${BUDGET_MS / 1000} s, each page read from a replica picture`, async () => {
    const run = await cleanRun();
    expect(run.status, `the shipped pages pass with the repo's safety list alone: ${tail(run)}`).toBe(0);
    const report = readJson<Report>(join(OUT, 'report.json'));
    expect(report.pages.filter((p) => !isPng(join(OUT, p.picture))).map((p) => `${p.fixture} ${p.page} ${p.window} ${p.theme}`), 'every page the check read has its replica picture').toEqual([]);
    if (run.ms >= BUDGET_MS) {
      const why = timingProblem();
      if (why) inconclusive(`AC7: the check took ${Math.round(run.ms)} ms, and this reading doesn't count: ${why}`);
    }
    expect(run.ms, 'the check\'s wall time in ms').toBeLessThan(BUDGET_MS);
  }, 60 * MIN);
});

describe(`AC8 ${ID.roles} a proportional time, an 18 pt icon and a page transition each fail`, () => {
  const cases: [string, string][] = [
    [PLANT.proportionalTime, 'figures'],
    [PLANT.icon18, 'icons'],
    [PLANT.pageFades, '15'],
  ];
  for (const [plant, rule] of cases) {
    it(`AC8 wrong program: ${plant} fails, naming rule ${rule}`, async () => {
      failsUnder(await plantedRun(plant), rule);
    }, 60 * MIN);
  }
});

describe(`AC9 ${ID.untitled} an untitled session's ID is never drawn`, () => {
  it(`AC9 on the busy fixture no drawn string holds the untitled session's ID or its first six characters`, async () => {
    const session = untitledSession();
    expect(session, `${BUSY} holds an untitled session ${UNTITLED}…`).toBeDefined();
    const { drawn } = await busyRead(session!);
    expect(drawn, 'the list and its page draw strings').not.toEqual([]);
    expect(drawn.filter((text) => text.includes(session!.slice(0, 6))), 'drawn strings holding the ID').toEqual([]);
  }, 30 * MIN);

  it(`AC9 wrong program: a row drawn "Session ${UNTITLED}" (${PLANT.rowDrawsId}) fails, naming the node`, async () => {
    failsUnder(await plantedRun(PLANT.rowDrawsId), 'ids', `Session ${UNTITLED}`, `session:${UNTITLED}`);
  }, 60 * MIN);
});

describe(`AC10 ${ID.controls} a control drawn like a label, alike controls and a small target each fail`, () => {
  it(`AC10 wrong program: Pop out drawn as secondary text (${PLANT.popOutAsText}) fails, naming needs-you-pop-out`, async () => {
    failsUnder(await plantedRun(PLANT.popOutAsText), 'controls', 'needs-you-pop-out');
  }, 60 * MIN);

  it(`AC10 wrong program: a card drawing Send, an option and a step's switch alike (${PLANT.controlsAlike}) fails, naming the three`, async () => {
    failsUnder(await plantedRun(PLANT.controlsAlike), 'controls', 'card-send', 'card-option:', 'card-step:');
  }, 60 * MIN);

  it(`AC10 wrong program: an 18 pt target (${PLANT.target18}) fails, naming needs-you-pop-out`, async () => {
    failsUnder(await plantedRun(PLANT.target18), 'targets', 'needs-you-pop-out');
  }, 60 * MIN);
});

describe(`AC11 ${ID.shown} shown to you: the report and contact sheet from the check run`, () => {
  it('AC11 the check run writes its report on every shipped page and a contact sheet, and reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right', async () => {
    const run = await cleanRun();
    expect(run.status, tail(run)).toBe(0);
    const report = readJson<Report>(join(OUT, 'report.json'));
    const missing: string[] = [];
    for (const fixture of FIXTURES) for (const window of WINDOWS) for (const theme of THEMES) {
      if (!report.pages.some((p) => p.fixture === fixture && p.window === window && p.theme === theme)) missing.push(`${fixture} ${window} ${theme}`);
    }
    expect(missing, 'every fixture is read at both windows in light and dark').toEqual([]);
    const pagesOf = (fixture: string): string[] => report.pages.filter((p) => p.fixture === fixture).map((p) => p.page);
    for (const prefix of ['ask/', 'session/', 'project/', 'page/agents', 'page/decided']) {
      expect(pagesOf('busy').some((p) => p.startsWith(prefix)), `the busy fixture's pages include ${prefix}`).toBe(true);
    }
    expect(pagesOf('source unreadable'), 'the source-unreadable fixture reads the Agents page').toContain('page/agents');
    expect(report.findings, 'the report holds no finding').toEqual([]);
    expect(isPng(join(OUT, 'contact-sheet.png')), `the run wrote ${join(OUT, 'contact-sheet.png')}`).toBe(true);
    const got = Object.fromEntries(['contact-sheet.png', 'report.json'].map((f) => [f, sha256File(join(OUT, f))]));
    console.log(`AC11: the report and contact sheet from this run in ${OUT}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    if (taste.verdict === null) inconclusive('AC11: no taste call is recorded for this report and contact sheet (TASTE.json holds none)');
    if (!taste.who || !taste.when) inconclusive('AC11: the taste call names no one or no time');
    if (JSON.stringify(Object.entries(taste.files ?? {}).sort()) !== JSON.stringify(Object.entries(got).sort())) inconclusive('AC11: the recorded taste call was made on other files than this run\'s');
    expect(taste.verdict, `the recorded taste call says the limits aren't right: ${taste.note ?? ''}`).toBe('looks_right');
  }, 60 * MIN);
});
