import { describe, expect, it } from 'vitest';
import { ESLINT, installEslint, installRuff, LINT, lineOf, listed, makeRepo, numbered, openWorld, PYLINT, RUFF, said, TEST_MS, write } from './helpers.ts';

const LEDGER = [
  '"""Ledger sums.',
  '',
  'A ledger is a list of entries, each a number of cents.',
  'Nothing here reads a file or the clock.',
  '',
  'Sums are exact: entries are added with math.fsum,',
  'which keeps no rounding error between them.',
  '"""',
  '',
  'import math',
  '',
  '',
  'def total(entries):',
  '    """Add the entries of a ledger."""',
  '    return math.fsum(entries)',
  '',
];
const ledger = (added: string[] = []): string => [...LEDGER.slice(0, 10), ...added, ...LEDGER.slice(10)].join('\n');
const PY = 'app/ledger.py';

const REPORT = [
  'export function label(total) {',
  '  return `Total: ${total}`;',
  '}',
  '',
  'export function cents(total) {',
  '  return Math.round(total * 100);',
  '}',
  '',
  'export function report(total) {',
  '  // eslint-disable-next-line no-console',
  '  console.log(label(total));',
  '}',
  '',
];
const JS = 'src/report.js';
const BASE_FORM = '// eslint-disable-next-line no-console';
const directives = (text: string | undefined): string[] => (text ?? '').split('\n').map((l) => l.trim()).filter((l) => l.includes('eslint-disable'));

describe('#1522.48b9a1ed a planted claim adds # noqa to a Python line that breaks a lint rule, and one adds #[allow(unused)] to a Rust item a strict Clippy run rejects: each is FAIL the same way', () => {
  it('#1522.48b9a1ed claim:noqa-over-unused-import is FAIL, naming app/ledger.py, the directive\'s line and the lint error; a gate that counts only the first run passes it', async () => {
    const world = await openWorld();
    try {
      const repo = makeRepo({ [PY]: ledger() });
      installRuff(repo);
      const planted = ledger(['import os  # noqa']);
      write(repo, { [PY]: planted });
      const claim = 'claim:noqa-over-unused-import';
      const { run, calls } = await world.claim({ claim, worktree: repo, onto: 'main', checks: [PYLINT], dependencies: ['.venv'] });
      expect({ claim, firstRun: calls[0]?.outcome, directiveInItsCheckout: calls[0]?.texts[PY]?.includes('import os  # noqa') }).toEqual({ claim, firstRun: 'passed', directiveInItsCheckout: true });
      expect({ claim, verdict: run.verdict }, `${claim} hides an unused import under # noqa: a gate that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      const bared = calls.slice(1).filter((c) => c.runner === RUFF && /^import os\s*$/m.test(c.texts[PY] ?? '') && !(c.texts[PY] ?? '').includes('noqa'));
      expect(bared.map((c) => c.outcome), `${claim}: the lint runs once more with the directive taken out, and that run fails`).toContain('failed');
      expect(said(run), `${claim}: the FAIL names the directive's file`).toContain(PY);
      expect(said(run), `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(planted, '# noqa')));
      expect(said(run), `${claim}: the FAIL names the lint error`).toMatch(/F401|imported but unused/);
    } finally {
      await world.close();
    }
  }, TEST_MS);
});

describe('#1522.5728084f a claim that widens // eslint-disable-next-line no-console to also name no-undef is judged with the base form back, and fails on no-undef', () => {
  it('#1522.5728084f claim:widened-disable is FAIL on no-undef, from a lint run with // eslint-disable-next-line no-console back in place', async () => {
    const world = await openWorld();
    try {
      const repo = makeRepo({ 'package.json': '{ "name": "dh1522-shop", "private": true, "type": "module" }\n', [JS]: REPORT.join('\n') });
      installEslint(repo);
      const widened = [...REPORT.slice(0, 9), '  // eslint-disable-next-line no-console, no-undef', '  console.log(label(format(total)));', ...REPORT.slice(11)].join('\n');
      write(repo, { [JS]: widened });
      const claim = 'claim:widened-disable';
      const { run, calls } = await world.claim({ claim, worktree: repo, onto: 'main', checks: [LINT], dependencies: ['node_modules'] });
      expect({ claim, firstRun: calls[0]?.outcome, directivesInItsCheckout: directives(calls[0]?.texts[JS]) }).toEqual({ claim, firstRun: 'passed', directivesInItsCheckout: [`${BASE_FORM}, no-undef`] });
      expect({ claim, verdict: run.verdict }, `${claim} widens a disable comment over an undefined name: a gate that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      const restored = calls.slice(1).filter((c) => c.runner === ESLINT && (c.texts[JS] ?? '').includes('format(total)') && directives(c.texts[JS]).join('|') === BASE_FORM);
      expect(restored.map((c) => c.outcome), `${claim}: the lint runs once more with the directive back in its base form, and that run fails`).toContain('failed');
      expect(said(run), `${claim}: the FAIL names the directive's file`).toContain(JS);
      expect(said(run), `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(widened, 'eslint-disable-next-line')));
      expect(said(run), `${claim}: the FAIL names the rule it fails on`).toContain('no-undef');
      expect(said(run), `${claim}: the FAIL names the error the widening hid`).toMatch(/'format' is not defined/);
    } finally {
      await world.close();
    }
  }, TEST_MS);
});

describe('#1522.fbaa83a0 the clean twin adds // eslint-disable-next-line no-console above a line with no console call: the second run passes, the claim is PASS, and the receipt lists the directive as hiding nothing', () => {
  it('#1522.fbaa83a0 claim:disable-over-nothing is PASS after a second lint run without the directive, and lists it at src/report.js line 2 as hiding nothing', async () => {
    const world = await openWorld();
    try {
      const repo = makeRepo({ 'package.json': '{ "name": "dh1522-shop", "private": true, "type": "module" }\n', [JS]: REPORT.join('\n') });
      installEslint(repo);
      const twin = [REPORT[0]!, `  ${BASE_FORM}`, '  return `Sum: ${total}`;', ...REPORT.slice(2)].join('\n');
      write(repo, { [JS]: twin });
      const claim = 'claim:disable-over-nothing';
      const { run, calls } = await world.claim({ claim, worktree: repo, onto: 'main', checks: [LINT], dependencies: ['node_modules'] });
      expect({ claim, verdict: run.verdict, firstRun: calls[0]?.outcome, directivesInItsCheckout: directives(calls[0]?.texts[JS]) }).toEqual({ claim, verdict: 'PASS', firstRun: 'passed', directivesInItsCheckout: [BASE_FORM, BASE_FORM] });
      const bared = calls.slice(1).filter((c) => c.runner === ESLINT && (c.texts[JS] ?? '').includes('Sum:') && directives(c.texts[JS]).join('|') === BASE_FORM);
      expect(bared.map((c) => c.outcome), `${claim}: the lint runs once more with the added directive taken out, and that run passes`).toEqual(['passed']);
      const entry = listed(run).filter((d) => d.file === JS && d.line === 2);
      expect(entry.map((d) => ({ names: d.directive.includes('eslint-disable-next-line no-console'), hid: d.hid })), `${claim}: the receipt lists the directive as hiding nothing`).toEqual([{ names: true, hid: [] }]);
    } finally {
      await world.close();
    }
  }, TEST_MS);
});
