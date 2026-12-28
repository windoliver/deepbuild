import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, inconclusive, none, type Line } from '../220/helpers.ts';
import { AC, TIMEOUT, run, scratch, tail, tilde } from './helpers.ts';

describe(`${AC[3]} every #220 formula acceptance test passes on the new typesetter`, () => {
  it(`${AC[3]} the #220 suite, run whole in a child vitest, passes every test`, () => {
    const report = join(scratch(), '220.json');
    const r = run(process.execPath, [
      join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', 'tests/acceptance/220', '--testTimeout=600000', '--no-file-parallelism',
      '--reporter=json', `--outputFile=${report}`,
    ], { env: { NO_COLOR: '1' } });
    expect(existsSync(report), `the #220 suite wrote its report (exit ${String(r.status)}): ${tail(r)}`).toBe(true);
    const json = JSON.parse(readFileSync(report, 'utf8')) as Line;
    const files = (json['testResults'] ?? []) as Line[];
    const tests = files.flatMap((f) => ((f['assertionResults'] ?? []) as Line[]).map((t) => ({ title: String(t['fullName'] ?? t['title']), status: String(t['status']), message: ((t['failureMessages'] ?? []) as string[]).join('\n') })));
    const fileErrors = files.filter((f) => f['status'] === 'failed' && ((f['assertionResults'] ?? []) as Line[]).length === 0).map((f) => `${String(f['name'])}: ${String(f['message'] ?? '')}`);
    expect(tests.length, `the #220 suite ran its tests: ${tilde(fileErrors.join('\n'))}`).toBeGreaterThan(0);
    const firstLine = (m: string) => tilde(m.split('\n').find((l) => l.trim() !== '') ?? '').slice(0, 600);
    const failed = tests.filter((t) => t.status === 'failed' && !/INCONCLUSIVE/.test(t.message)).map((t) => `${t.title}: ${firstLine(t.message)}`);
    none([...fileErrors.map(tilde), ...failed], `#220 tests that fail (${tests.filter((t) => t.status === 'passed').length} of ${tests.length} passed)`);
    const open = tests.filter((t) => t.status !== 'passed').map((t) => `${t.title} (${t.status}): ${firstLine(t.message)}`);
    if (open.length) inconclusive(`#220 tests not passed: ${open.join('; ')}`);
    expect(r.status, `the #220 suite's vitest exits 0: ${tail(r)}`).toBe(0);
  }, TIMEOUT);
});
