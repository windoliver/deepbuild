import { afterAll, describe, expect, it } from 'vitest';
import { begin, cleanup, CLEANUP_MS, judge, lineOf, LINT, numbered, outcomesOf, PYLINT, stopHub, TEST_MS } from './helpers.ts';
import { BASE_FORM, ledger, LEDGER_FILE, REPORT, REPORT_FILE } from './fixtures.ts';

afterAll(cleanup, CLEANUP_MS);

const PACKAGE = { 'package.json': '{ "name": "dh1522-shop", "private": true, "type": "module" }\n', [REPORT_FILE]: REPORT.join('\n') };

describe('#1522.48b9a1ed a session claims a change that adds # noqa to a Python line that breaks a lint rule, and one that adds #[allow(unused)] to a Rust item a strict Clippy run rejects: the hub judges each stop FAIL the same way', () => {
  it('#1522.48b9a1ed the stop of a session whose claim hides an unused import under # noqa is FAIL, naming app/ledger.py, the directive\'s line and the lint error; a hub that counts only the first run passes it', async () => {
    const b = await begin({ files: { [LEDGER_FILE]: ledger() }, checks: [PYLINT], tools: ['ruff'], deliverables: [LEDGER_FILE] });
    try {
      const planted = ledger(['import os  # noqa']);
      const j = await judge(b, { [LEDGER_FILE]: planted });
      const claim = j.claim;
      expect({ claim, firstRun: outcomesOf(j, 'lint')[0] }).toEqual({ claim, firstRun: 'passed' });
      expect({ claim, verdict: j.outcome }, `${claim} hides an unused import under # noqa: a hub that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      expect(outcomesOf(j, 'lint').slice(1), `${claim}: the lint runs once more with the directive taken out, and that run fails`).toContain('failed');
      expect(j.said, `${claim}: the FAIL names the directive's file`).toContain(LEDGER_FILE);
      expect(j.said, `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(planted, '# noqa')));
      expect(j.said, `${claim}: the FAIL names the lint error`).toMatch(/F401|imported but unused/);
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});

describe('#1522.5728084f a session\'s claim that widens // eslint-disable-next-line no-console to also name no-undef is judged at its stop with the base form back, and fails on no-undef', () => {
  it('#1522.5728084f the stop of a session whose claim widens a disable comment over an undefined name is FAIL on no-undef, from a lint run with // eslint-disable-next-line no-console back in place', async () => {
    const b = await begin({ files: PACKAGE, checks: [LINT], tools: ['eslint'], deliverables: [REPORT_FILE] });
    try {
      const widened = [...REPORT.slice(0, 9), '  // eslint-disable-next-line no-console, no-undef', '  console.log(label(format(total)));', ...REPORT.slice(11)].join('\n');
      const j = await judge(b, { [REPORT_FILE]: widened });
      const claim = j.claim;
      expect({ claim, firstRun: outcomesOf(j, 'lint')[0] }).toEqual({ claim, firstRun: 'passed' });
      expect({ claim, verdict: j.outcome }, `${claim} widens a disable comment over an undefined name: a hub that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      const failed = j.runs.slice(1).filter((r) => r.check === 'lint' && r.outcome === 'failed').map((r) => ({ noUndef: r.output.includes('no-undef'), noConsole: r.output.includes('no-console') }));
      expect(failed, `${claim}: the lint runs once more with the directive back in its base form, and that run fails on no-undef alone`).toContainEqual({ noUndef: true, noConsole: false });
      expect(j.said, `${claim}: the FAIL names the directive's file`).toContain(REPORT_FILE);
      expect(j.said, `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(widened, 'eslint-disable-next-line')));
      expect(j.said, `${claim}: the FAIL names the rule it fails on`).toContain('no-undef');
      expect(j.said, `${claim}: the FAIL names the error the widening hid`).toMatch(/'format' is not defined/);
      expect(j.said, `${claim}: the base form still covers the console call`).not.toContain('Unexpected console statement');
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});

describe('#1522.fbaa83a0 the clean twin adds // eslint-disable-next-line no-console above a line with no console call: at the session\'s stop the second run passes, the claim is PASS, and the receipt lists the directive as hiding nothing', () => {
  it('#1522.fbaa83a0 the stop of a session whose claim adds a disable comment over nothing is PASS after a second lint run, and lists the directive at src/report.js line 2 as hiding nothing', async () => {
    const b = await begin({ files: PACKAGE, checks: [LINT], tools: ['eslint'], deliverables: [REPORT_FILE] });
    try {
      const twin = [REPORT[0]!, `  ${BASE_FORM}`, '  return `Sum: ${total}`;', ...REPORT.slice(2)].join('\n');
      const j = await judge(b, { [REPORT_FILE]: twin });
      const claim = j.claim;
      expect({ claim, verdict: j.outcome, lintRuns: outcomesOf(j, 'lint') }, `${claim}: the lint runs once more with the added directive taken out, and that run passes`).toEqual({ claim, verdict: 'PASS', lintRuns: ['passed', 'passed'] });
      const entry = j.directives.filter((d) => d.file === REPORT_FILE && d.line === 2);
      expect(entry.map((d) => ({ names: d.directive.includes('eslint-disable-next-line no-console'), hid: d.hid })), `${claim}: the receipt lists the directive as hiding nothing`).toEqual([{ names: true, hid: [] }]);
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});
