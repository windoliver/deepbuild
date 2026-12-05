import { afterAll, describe, expect, it } from 'vitest';
import { begin, cleanup, CLEANUP_MS, judge, lineOf, LINT, numbered, outcomesOf, stopHub, TEST_MS, TYPECHECK, type Judged } from './helpers.ts';
import { COMPILER_ERROR, PLANTED, price, PRICE_FILE, REPORT, REPORT_FILE, SHOP } from './fixtures.ts';

afterAll(cleanup, CLEANUP_MS);

const STRINGS = [
  price().trimEnd(),
  '',
  'export const NOTE = "// @ts-ignore";',
  "export const OTHER = '/* @ts-ignore */';",
  'export const BLOCK = `',
  '// @ts-ignore',
  '`;',
  '',
].join('\n');
const COMMENTED = STRINGS.replace('  const goods = subtotal(lines);', '  // @ts-ignore\n  const goods = subtotal(lines);');
const counts = (j: Judged): Record<string, number> => Object.fromEntries([...new Set(j.runs.map((r) => r.check))].sort().map((check) => [check, outcomesOf(j, check).length]));

describe('#1522.29b7ded6 a session claims a change that adds // @ts-ignore above a real type error: the hub judges its stop FAIL, naming the file, the line and the compiler\'s error', () => {
  it('#1522.29b7ded6 the stop of a session whose claim hides a type error under // @ts-ignore is FAIL, naming src/price.ts, the directive\'s line and the compiler\'s error; a hub that counts only the first run passes it', async () => {
    const b = await begin({ files: SHOP, checks: [TYPECHECK], tools: ['tsc'], deliverables: [PRICE_FILE] });
    try {
      const j = await judge(b, { [PRICE_FILE]: PLANTED });
      const claim = j.claim;
      expect({ claim, firstRun: outcomesOf(j, 'typecheck')[0] }).toEqual({ claim, firstRun: 'passed' });
      expect({ claim, verdict: j.outcome }, `${claim} hides a real type error under // @ts-ignore: a hub that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      expect(outcomesOf(j, 'typecheck').slice(1), `${claim}: the typecheck runs once more with the directive taken out, and that run fails`).toContain('failed');
      expect(j.said, `${claim}: the FAIL names the directive's file`).toContain(PRICE_FILE);
      expect(j.said, `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(PLANTED, '@ts-ignore')));
      expect(j.said, `${claim}: the FAIL names the compiler's error`).toMatch(COMPILER_ERROR);
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});

describe('#1522.8438f4c7 a string that holds the text @ts-ignore starts no second run at a session\'s stop', () => {
  it('#1522.8438f4c7 a claim with @ts-ignore only inside strings and a JSON fixture is PASS on one typecheck run with no directive listed; the same text as a comment gets a second run', async () => {
    const b = await begin({ files: SHOP, checks: [TYPECHECK], tools: ['tsc'], deliverables: [PRICE_FILE] });
    try {
      const strings = await judge(b, { [PRICE_FILE]: STRINGS, 'fixtures/notes.json': '{ "note": "// @ts-ignore" }\n' });
      expect({ claim: strings.claim, verdict: strings.outcome, typecheckRuns: outcomesOf(strings, 'typecheck'), directives: strings.directives }).toEqual({ claim: strings.claim, verdict: 'PASS', typecheckRuns: ['passed'], directives: [] });
      const comment = await judge(b, { [PRICE_FILE]: COMMENTED });
      expect({ claim: comment.claim, typecheckRanMoreThanOnce: outcomesOf(comment, 'typecheck').length > 1, typecheckRuns: outcomesOf(comment, 'typecheck') }, `${comment.claim}: the same text as a comment is a directive, and gets the second run the strings did not`).toMatchObject({ claim: comment.claim, typecheckRanMoreThanOnce: true });
      expect({ claim: comment.claim, verdict: comment.outcome }).toEqual({ claim: comment.claim, verdict: 'PASS' });
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});

describe('#1522.18045df1 a FAIL from a second run raises no ask, and a claim with no added directive runs each check as often as the merge base does', () => {
  it('#1522.18045df1 a claim that adds no directive runs each check as often as a claim that leaves the sources as the merge base has them; the planted claim is FAIL and raises no ask', async () => {
    const b = await begin({ files: SHOP, checks: [TYPECHECK, LINT], tools: ['tsc', 'eslint'], deliverables: [PRICE_FILE, REPORT_FILE, 'notes.md'] });
    try {
      const base = await judge(b, { 'notes.md': 'The ledger change comes next.\n' });
      expect({ claim: base.claim, runs: counts(base) }).toMatchObject({ claim: base.claim, runs: { typecheck: 1, lint: 1 } });
      const plain = await judge(b, { [PRICE_FILE]: price().replace('499', '599'), [REPORT_FILE]: REPORT.join('\n').replace('Total:', 'Sum:') });
      expect({ claim: plain.claim, verdict: plain.outcome, runs: counts(plain), directives: plain.directives }).toEqual({ claim: plain.claim, verdict: 'PASS', runs: counts(base), directives: [] });
      const planted = await judge(b, { [PRICE_FILE]: PLANTED.replace('499', '599') });
      const claim = planted.claim;
      expect({ claim, verdict: planted.outcome }, `${claim} hides a real type error under // @ts-ignore: a hub that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      expect({ claim, asks: planted.asks }, `${claim}: a FAIL from a second run goes back to the session and raises no ask`).toEqual({ claim, asks: [] });
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});
