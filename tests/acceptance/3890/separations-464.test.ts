import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, none, sha256 } from './helpers.ts';

const SUITE = 'tests/acceptance/464';
const AT_BASE: Record<string, string> = {
  'separations.test.ts': '40618c742ce55bcb67f278d3f058791058ed75be0e5d3aa8e3bc864cecd6e33f',
  'helpers.ts': '9eeeee1025837f6851c83d41bcc883291c2564a7c66add17da784d953aad80c2',
  'fixtures/look.json': '9151311dfa05e5098942a525795ca9f445de0963e67ea92e7fba46e6f580cc4e',
  'tsconfig.json': 'c5b0031dc2191959d86202363d79087b03e941d881587792b08e308dc9e69c0a',
};

interface Assertion { title: string; fullName?: string; status: string; failureMessages?: string[] }

describe(`${AC[2]} #464's separations suite passes unchanged`, () => {
  it(`${AC[2]} #464's separations suite, its files as at the base, passes both its tests: two separated rects still overprint to the multiply of their colors in the overlap`, () => {
    none(Object.entries(AT_BASE).flatMap(([file, want]) => {
      const got = sha256(readFileSync(join(REPO, SUITE, file)));
      return got === want ? [] : [`${SUITE}/${file} is changed from the base (SHA-256 ${got}, not ${want})`];
    }), `${AC[2]} the suite is unchanged`);
    const dir = mkdtempSync(join(tmpdir(), 'deep-3890-464-'));
    const cache = join(REPO, SUITE, 'node_modules');
    const cacheBefore = existsSync(cache);
    try {
      const report = join(dir, 'report.json');
      const r = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', SUITE, '--no-file-parallelism', '--testTimeout=600000', '--reporter=json', `--outputFile=${report}`, 'separations.test.ts'], {
        cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 7_000_000, killSignal: 'SIGKILL',
      });
      expect(existsSync(report), `the run of ${SUITE}/separations.test.ts wrote its report; exit ${r.status}; ${(r.stdout ?? '').slice(-2000)} ${(r.stderr ?? '').slice(-2000)}`).toBe(true);
      const parsed = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { name: string; assertionResults?: Assertion[] }[] };
      const results = (parsed.testResults ?? []).filter((f) => f.name.endsWith('separations.test.ts')).flatMap((f) => f.assertionResults ?? []);
      const said = results.map((t) => `${t.status}: ${t.title}${t.failureMessages?.length ? ` (${t.failureMessages.join(' ').slice(0, 1500)})` : ''}`).join('\n');
      expect(results.length, `${SUITE}/separations.test.ts reports its two tests:\n${said}`).toBe(2);
      expect(results.filter((t) => t.status === 'passed').length, `both of ${SUITE}/separations.test.ts's tests pass:\n${said}`).toBe(2);
      expect(results.some((t) => /overprint to the multiply of their colors/.test(t.title)), `the overprint test is among them:\n${said}`).toBe(true);
      expect(r.status, `vitest exits 0 on ${SUITE}/separations.test.ts`).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      if (!cacheBefore) rmSync(cache, { recursive: true, force: true });
    }
  });
});
