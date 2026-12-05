import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { REPO } from './helpers.ts';

interface VitestReport { numPassedTests: number; numFailedTests: number; testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }

function runVitestFileForReport(root: string, file: string, namePattern: string): { report: VitestReport | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4380-redraft-11d282b6-'));
  try {
    const out = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'NODE_ENV' && k !== 'TEST'));
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', root, file, '-t', namePattern, '--reporter=json', `--outputFile=${out}`], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    });
    let report: VitestReport | null = null;
    try { report = JSON.parse(readFileSync(out, 'utf8')) as VitestReport; } catch { report = null; }
    return { report, output: `${run.stdout ?? ''}\n${run.stderr ?? ''}`.slice(-4000) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it('AC4 #4380.11d282b6 #499\'s seek into a recursive reverb still matches playing bit for bit, and its planted restore that zeros the reverb\'s delay lines still fails it, naming the processor', () => {
  const { report, output } = runVitestFileForReport(join(REPO, 'tests', 'acceptance', '499', 'mix'), 'seek.test.ts', '^AC2 ');
  expect(report, `#499's mix suite ran and wrote its report:\n${output}`).not.toBeNull();
  const results = report!.testResults.flatMap((t) => t.assertionResults).filter((a) => a.status !== 'skipped' && a.status !== 'pending');
  expect(results.map((a) => a.title), `#499's AC2 ran, alone:\n${output}`).toHaveLength(1);
  expect(results[0]!.status, `#499's AC2 passes: playing equals seeking, and its planted reverb_restores_without_tail differs from the first sample after the seek, naming \`verb\`: ${results[0]!.failureMessages.join('\n').slice(0, 4000)}`).toBe('passed');
}, 6 * 60 * 60 * 1000);
