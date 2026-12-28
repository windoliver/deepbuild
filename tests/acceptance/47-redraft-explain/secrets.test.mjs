import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { after, test } from 'node:test';
import { CORPUS, cleanup, gitleaks, plantedCopy } from './helpers.mjs';

after(cleanup);

test('#47.8f0e2354 gitleaks with the repo\'s rules finds nothing in adapters/corpus, and the same scan finds a private key planted in a copy of it', { timeout: 1_200_000 }, (t) => { // deadline: two scans of the corpus end as a failure if one hangs
  let reports;
  let copy;
  t.after(() => {
    if (reports) rmSync(reports, { recursive: true, force: true });
    if (copy) rmSync(copy.dir, { recursive: true, force: true });
  });
  reports = realpathSync(mkdtempSync(join(tmpdir(), 'd47r-')));
  copy = plantedCopy();

  const control = gitleaks(copy.source, join(reports, 'planted.json'));
  assert.equal(control.status, 3, `gitleaks over a copy of the corpus with a planted private key exited ${control.status}, not 3 (leaks found):\n${control.stderr}`);
  assert.ok(Array.isArray(control.findings), 'gitleaks wrote no JSON report for the planted copy');
  const where = control.findings.map((finding) => resolve(copy.source, finding.File));
  assert.ok(control.findings.some((finding, at) => where[at] === copy.planted && finding.RuleID === 'private-key'), `gitleaks did not report the planted private key; it reported ${JSON.stringify(control.findings.map((finding) => [finding.RuleID, finding.File]))}`);

  const scan = gitleaks(CORPUS, join(reports, 'corpus.json'));
  const named = (scan.findings ?? []).map((finding) => `${finding.RuleID} in ${relative(CORPUS, resolve(CORPUS, finding.File))}:${finding.StartLine}`);
  assert.equal(scan.status, 0, `gitleaks over adapters/corpus exited ${scan.status}, not 0 (no leaks):\n${named.join('\n') || scan.stderr}`);
  assert.deepEqual(named, [], `gitleaks found secrets in adapters/corpus:\n${named.join('\n')}`);
});
