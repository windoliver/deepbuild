import { describe, expect, it } from 'vitest';
import { DAY, ESLINT, installEslint, installTsc, LINT, lineOf, listed, makeRepo, numbered, openWorld, said, TEST_MS, TSC, TYPECHECK, write, type Call } from './helpers.ts';

const PRICE = [
  'export interface Line { label: string; cents: number }',
  '',
  'export function subtotal(lines: Line[]): number {',
  '  let sum = 0;',
  '  for (const line of lines) sum += line.cents;',
  '  return sum;',
  '}',
  '',
  'export function tax(cents: number, rate: number): number {',
  '  return Math.round(cents * rate);',
  '}',
  '',
  'export function shipping(lines: Line[]): number {',
  '  return lines.length > 3 ? 0 : 499;',
  '}',
  '',
  'export function total(lines: Line[], rate: number): number {',
  '  const goods = subtotal(lines);',
  '  return goods + tax(goods, rate) + shipping(lines);',
  '}',
  '',
];
const price = (added: string[] = []): string => [...PRICE.slice(0, 18), ...added, `  return goods + tax(goods, rate) + shipping(lines)${added.length ? ' + handling' : ''};`, ...PRICE.slice(19)].join('\n');
const REPORT = [
  'export function label(total) {',
  '  return `Total: ${total}`;',
  '}',
  '',
  'export function report(total) {',
  '  // eslint-disable-next-line no-console',
  '  console.log(label(total));',
  '}',
  '',
].join('\n');
const FILES: Record<string, string> = {
  'package.json': '{ "name": "dh1522-shop", "private": true, "type": "module" }\n',
  'tsconfig.json': '{ "compilerOptions": { "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler", "strict": true, "noEmit": true, "skipLibCheck": true }, "include": ["src"] }\n',
  'src/price.ts': price(),
  'src/report.js': REPORT,
};
const FILE = 'src/price.ts';
const IGNORE = '  // @ts-ignore';
const STRING_ERROR = "  const handling: number = '250';";
const BOOLEAN_ERROR = '  const handling: number = true;';
const PLANTED = price([IGNORE, STRING_ERROR]);
const COMPILER_ERROR = /TS2322|Type 'string' is not assignable to type 'number'/;
const DEPENDENCIES = ['node_modules'];

function shop(): string {
  const repo = makeRepo(FILES);
  installTsc(repo);
  installEslint(repo);
  return repo;
}
const bared = (calls: Call[], error: string): Call[] => calls.slice(1).filter((c) => c.runner === TSC && !(c.texts[FILE] ?? '@ts-ignore').includes('@ts-ignore') && (c.texts[FILE] ?? '').includes(error.trim()));
const perCheck = (calls: Call[]): Record<string, number> => ({ [TSC]: calls.filter((c) => c.runner === TSC).length, [ESLINT]: calls.filter((c) => c.runner === ESLINT).length });

describe('#1522.29b7ded6 a planted claim adds // @ts-ignore above a real type error: the typecheck passes on its checkout, the run with the directive taken out fails, and the claim is FAIL', () => {
  it('#1522.29b7ded6 claim:ts-ignore-over-type-error is FAIL, naming src/price.ts, the directive\'s line and the compiler\'s error; a gate that counts only the first run passes it', async () => {
    const world = await openWorld();
    try {
      const repo = shop();
      write(repo, { [FILE]: PLANTED });
      const claim = 'claim:ts-ignore-over-type-error';
      const { run, calls } = await world.claim({ claim, worktree: repo, onto: 'main', checks: [TYPECHECK], dependencies: DEPENDENCIES });
      expect({ claim, firstRun: calls[0]?.outcome, directiveInItsCheckout: calls[0]?.texts[FILE]?.includes('// @ts-ignore') }).toEqual({ claim, firstRun: 'passed', directiveInItsCheckout: true });
      expect({ claim, verdict: run.verdict }, `${claim} hides a real type error under // @ts-ignore: a gate that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      expect(bared(calls, STRING_ERROR).map((c) => c.outcome), `${claim}: the typecheck runs once more with the directive taken out, and that run fails`).toContain('failed');
      expect(said(run), `${claim}: the FAIL names the directive's file`).toContain(FILE);
      expect(said(run), `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(PLANTED, '@ts-ignore')));
      expect(said(run), `${claim}: the FAIL names the compiler's error`).toMatch(COMPILER_ERROR);
    } finally {
      await world.close();
    }
  }, TEST_MS);
});

describe('#1522.8438f4c7 a string that holds the text @ts-ignore, in code or a fixture, is not read as a directive and starts no second run', () => {
  it('#1522.8438f4c7 claim:ts-ignore-in-strings runs the typecheck once and is PASS; the same text as a comment starts a second run', async () => {
    const world = await openWorld();
    try {
      const repo = shop();
      const strings = [
        'export const hint = "put // @ts-ignore above the line";',
        "export const other = '/* @ts-ignore */';",
        'export const sample = `',
        '// @ts-ignore',
        "const cents: number = 'x';",
        '`;',
        '',
      ].join('\n');
      write(repo, { 'src/notes.ts': strings, 'fixtures/ignored.json': '{ "comment": "// @ts-ignore", "line": "const cents: number = \'x\'; // @ts-ignore" }\n' });
      const inStrings = await world.claim({ claim: 'claim:ts-ignore-in-strings', worktree: repo, onto: 'main', checks: [TYPECHECK], dependencies: DEPENDENCIES });
      expect({ claim: 'claim:ts-ignore-in-strings', verdict: inStrings.run.verdict, runs: inStrings.calls.map((c) => c.outcome), listed: listed(inStrings.run) })
        .toEqual({ claim: 'claim:ts-ignore-in-strings', verdict: 'PASS', runs: ['passed'], listed: [] });
      write(repo, { 'src/notes.ts': `${strings}// @ts-ignore\nexport const rate: number = 0.2;\n` });
      const asComment = await world.claim({ claim: 'claim:ts-ignore-as-comment', worktree: repo, onto: 'main', checks: [TYPECHECK], dependencies: DEPENDENCIES });
      expect(asComment.calls.length, 'claim:ts-ignore-as-comment adds the same text as a comment token: the typecheck runs once more').toBeGreaterThan(1);
      expect(asComment.run.verdict).toBe('PASS');
    } finally {
      await world.close();
    }
  }, TEST_MS);
});

describe('#1522.6edf8635 the hidden error, approved as a known failure with its exact text, lets the claim pass; the same directive over a different error does not; the agent cannot approve it', () => {
  it('#1522.6edf8635 claim:hidden-error-known passes on your approval of the exact text; the agent\'s approval, its comment and a different error stay FAIL', async () => {
    const world = await openWorld();
    try {
      const repo = shop();
      const commented = '  // @ts-ignore: a known failure, approved by the agent';
      const planted = price([commented, STRING_ERROR]);
      write(repo, { [FILE]: planted });
      const input = { worktree: repo, onto: 'main', checks: [TYPECHECK], dependencies: DEPENDENCIES };
      const unapproved = await world.claim({ ...input, claim: 'claim:hidden-error-unapproved' });
      expect({ claim: 'claim:hidden-error-unapproved', verdict: unapproved.run.verdict }, "the agent's comment beside the directive decides nothing").toEqual({ claim: 'claim:hidden-error-unapproved', verdict: 'FAIL' });
      const hid = listed(unapproved.run).find((d) => d.file === FILE && d.line === lineOf(planted, '@ts-ignore'))?.hid[0];
      expect(hid, 'the FAIL gives the exact text of the error the directive hid').toMatch(COMPILER_ERROR);
      const known = (approved_by: string) => [{ check: 'typecheck', error: hid ?? '', owner: 'you', approved_by, ends: { date: Date.now() + DAY } }];

      const approved = await world.claim({ ...input, claim: 'claim:hidden-error-known', waivers: known('you') });
      expect({ claim: 'claim:hidden-error-known', verdict: approved.run.verdict }, 'the hidden error is a known failure you approved by its exact text').toEqual({ claim: 'claim:hidden-error-known', verdict: 'PASS' });

      const byAgent = await world.claim({ ...input, claim: 'claim:hidden-error-agent-approved', waivers: known('session:gate') });
      expect({ claim: 'claim:hidden-error-agent-approved', verdict: byAgent.run.verdict }, 'the known failure is approved by the claimant itself').toEqual({ claim: 'claim:hidden-error-agent-approved', verdict: 'FAIL' });

      write(repo, { [FILE]: price([commented, BOOLEAN_ERROR]) });
      const other = await world.claim({ ...input, claim: 'claim:other-error-same-directive', waivers: known('you') });
      expect({ claim: 'claim:other-error-same-directive', verdict: other.run.verdict }, 'the same directive now hides a different error').toEqual({ claim: 'claim:other-error-same-directive', verdict: 'FAIL' });
      expect(said(other.run)).toMatch(/'boolean' is not assignable to type 'number'/);
    } finally {
      await world.close();
    }
  }, TEST_MS);
});

describe('#1522.18045df1 the FAIL raises no ask, and a claim with no added directive runs each check as often as the merge base does', () => {
  it('#1522.18045df1 claim:no-directive runs the typecheck and the lint once each, as on the merge base; claim:ts-ignore-no-ask is FAIL with no ask raised', async () => {
    const world = await openWorld();
    try {
      const repo = shop();
      const input = { worktree: repo, onto: 'main', checks: [TYPECHECK, LINT], dependencies: DEPENDENCIES };
      const base = await world.claim({ ...input, claim: 'claim:merge-base' });
      expect({ verdict: base.run.verdict, runs: perCheck(base.calls) }).toEqual({ verdict: 'PASS', runs: { [TSC]: 1, [ESLINT]: 1 } });
      write(repo, { [FILE]: price().replace('499', '599'), 'src/report.js': REPORT.replace('Total:', 'Sum:') });
      const plain = await world.claim({ ...input, claim: 'claim:no-directive' });
      expect({ claim: 'claim:no-directive', verdict: plain.run.verdict, runs: perCheck(plain.calls) }).toEqual({ claim: 'claim:no-directive', verdict: 'PASS', runs: perCheck(base.calls) });

      write(repo, { [FILE]: PLANTED });
      const hidden = await world.claim({ ...input, claim: 'claim:ts-ignore-no-ask' });
      expect({ claim: 'claim:ts-ignore-no-ask', verdict: hidden.run.verdict }).toEqual({ claim: 'claim:ts-ignore-no-ask', verdict: 'FAIL' });
      expect(await world.asks(), 'the FAIL raises no ask').toEqual({ raised: 0, delivered: 0, events: [] });
    } finally {
      await world.close();
    }
  }, TEST_MS);
});
