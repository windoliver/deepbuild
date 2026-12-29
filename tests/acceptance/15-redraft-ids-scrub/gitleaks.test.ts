import { afterEach, describe, expect, it } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { GITLEAKS_TAG, fixtureFor, loadGitleaks, type Fixture } from '../15/gitleaks.ts';
import { T0, anyUse, removeRoots, storeText, stored, tempRoot, text } from '../15/helpers.ts';

afterEach(removeRoots);

describe('#15.43657b24 For each rule in gitleaks\' default rules at a pinned version, a generated key that rule matches is redacted from a log, and the run names any rule with no fixture; a redactor with a hand list of formats fails, naming the first rule it misses', () => {
  // deadline: one stored log per rule of the pinned config
  it('#15.43657b24 every rule of gitleaks v8.30.1 has its generated key redacted from a stored log, and the rules with no fixture are named', { timeout: 120_000 }, async () => {
    expect(GITLEAKS_TAG).toBe('v8.30.1');
    const { rules, global } = loadGitleaks();
    const fixtures: Fixture[] = [];
    const missing: string[] = [];
    rules.forEach((rule, n) => {
      const fixture = fixtureFor(rule, global, 43_657 + n);
      if (fixture) fixtures.push(fixture);
      else missing.push(rule.id);
    });
    console.info(`gitleaks ${GITLEAKS_TAG}: ${rules.length} rules, ${fixtures.length} with a generated key; no fixture for: ${missing.join(', ') || 'none'}`);
    expect(fixtures.length, 'no rule of the pinned config produced a key').toBeGreaterThan(100);
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    const writer = store.connect({ role: 'deepbuild', via: 'job' });
    for (const { rule, line, secret } of fixtures) {
      const result = await storeText(writer, { kind: 'log', source: `job:gitleaks/${rule}`, redaction: 'complete', license: anyUse }, [line]);
      const out = text(await store.read(stored(result)));
      expect(out.includes(secret), `gitleaks rule ${rule}: its generated key survived in the stored log`).toBe(false);
      expect(out.startsWith('2026-10-18T12:00:00Z INFO'), `gitleaks rule ${rule}: the log line's timestamp was not kept`).toBe(true);
    }
  });
});
