import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, BASE_SHA, REPO, inconclusive, requireMetal, withoutGitVars } from './helpers.ts';

const SUITE = 'tests/acceptance/446';
const git = (args: string[]) => spawnSync('git', args, { cwd: REPO, encoding: 'utf8', env: withoutGitVars(), maxBuffer: 64 * 1024 * 1024 });

interface Report { testResults: { name: string; assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }

describe(`${AC[2]} #446's suite passes with no edit`, () => {
  it(`${AC[2]} tests/acceptance/446 is byte for byte as at the merge base, with nothing added`, () => {
    const diff = git(['diff', '--stat', '--exit-code', BASE_SHA, '--', SUITE]);
    expect(diff.status, `#446's suite is unedited since ${BASE_SHA.slice(0, 10)}:\n${diff.stdout}${diff.stderr}`).toBe(0);
    const added = git(['status', '--porcelain', '--untracked-files=all', '--', SUITE]);
    expect(added.stdout.trim(), `#446's suite holds no file the merge base lacks`).toBe('');
  });

  it(`${AC[2]} run as it is, every test of #446's suite passes`, () => {
    requireMetal();
    const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
    expect(existsSync(vitest), 'vitest is installed (npm ci)').toBe(true);
    const dir = mkdtempSync(join(tmpdir(), 'deep-2706-446-'));
    try {
      const report = join(dir, 'report.json');
      const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'NODE_ENV' && k !== 'TEST'));
      const r = spawnSync(process.execPath, [vitest, 'run', '--root', SUITE, '--no-file-parallelism', '--reporter=json', '--outputFile', report],
        { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 7_000_000, killSignal: 'SIGKILL', env: { ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
      expect(existsSync(report), `vitest wrote its report (exit ${r.status}); stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(true);
      const results = (JSON.parse(readFileSync(report, 'utf8')) as Report).testResults.flatMap((t) => t.assertionResults.map((a) => ({ ...a, file: t.name.slice(t.name.indexOf(SUITE)) })));
      const lines = results.map((a) => `${a.status}: ${a.file} ${a.title}${a.failureMessages.length ? ` — ${a.failureMessages.join(' | ').slice(0, 500)}` : ''}`);
      expect(results.length, `the report holds #446's tests:\n  ${lines.join('\n  ')}`).toBeGreaterThan(0);
      const unpassed = results.filter((a) => a.status !== 'passed');
      if (unpassed.length > 0 && unpassed.every((a) => a.failureMessages.some((m) => /INCONCLUSIVE|BLOCKED/.test(m)))) inconclusive(`#446's suite could not be judged here:\n  ${lines.join('\n  ')}`);
      expect(unpassed.map((a) => `${a.status}: ${a.file} ${a.title}`), `every test of #446's suite passes:\n  ${lines.join('\n  ')}`).toEqual([]);
      expect(r.status, `vitest exited 0; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 7_200_000);
});
