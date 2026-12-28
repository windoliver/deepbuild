import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, arr, blocked, isObject, obj, skipOffReference, tilde, useDir, type JsonValue } from './helpers.ts';

const dir = useDir();
const SWEEP = ['#2033.572c2d31', '#2033.6912f5fe', '#2033.51cea4a6', '#2033.4b94b05f'];
const SUN_LIT = '#2033.572c2d31';

interface Result { title: string; status: string; failures: string[] }

function runSweep(out: string): Result[] {
  const report = join(out, 'sweep.json');
  const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'tests/acceptance/2033/', '--testTimeout=1200000', '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL',
  });
  if (run.error) throw Error(`#2033's sweep could not run: ${run.error.message}`);
  let parsed: JsonValue = null;
  try { parsed = JSON.parse(readFileSync(report, 'utf8')) as JsonValue; } catch { parsed = null; }
  expect(isObject(parsed), `#2033's sweep wrote its report (exit ${String(run.status)}): ${tilde(`${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-3000)}`).toBe(true);
  return arr(obj(parsed, 'the sweep\'s report')['testResults'], 'testResults').flatMap((file) => arr(obj(file, 'a file\'s results')['assertionResults'], 'assertionResults')).map((value) => {
    const r = obj(value, 'a test\'s result');
    return { title: String(r['fullName'] ?? r['title']), status: String(r['status']), failures: arr(r['failureMessages'] ?? [], 'failureMessages').map((m) => tilde(String(m))) };
  });
}

const firstElevation = (results: Result[]): string | null => {
  const text = results.filter((r) => r.title.includes(SUN_LIT) && r.status === 'failed').flatMap((r) => r.failures).join('\n');
  return text.match(/elevation (\d+)°/)?.[1] ?? null;
};
const lightsNamed = (results: Result[]): string[] => [...new Set(results.filter((r) => r.status === 'failed').flatMap((r) => r.failures).join('\n').match(/the (spot|point) light at \d+ m/g) ?? [])];

describe(`${AC[3]} #2033's sweep, unedited, over the maps as they are made`, () => {
  it(`${AC[3]} #2033's sweep passes with no edit at every sun elevation, cascade and local light it names`, (ctx) => {
    skipOffReference(ctx.skip);
    const results = runSweep(dir());
    const blockedBy = results.filter((r) => r.failures.some((m) => m.includes('BLOCKED:')));
    if (blockedBy.length) blocked(`#2033's sweep is blocked: ${blockedBy.map((r) => `${r.title}: ${r.failures[0]!.slice(0, 600)}`).join('; ')}`);
    const skipped = results.filter((r) => r.status !== 'passed' && r.status !== 'failed');
    if (skipped.length) ctx.skip(`INCONCLUSIVE: #2033's sweep didn't judge ${skipped.map((r) => `${r.title} (${r.status})`).join(', ')}; this is not a pass`);
    for (const id of SWEEP) expect(results.some((r) => r.title.includes(id)), `#2033's sweep holds its test ${id}`).toBe(true);
    const failed = results.filter((r) => r.status === 'failed');
    const elevation = firstElevation(results);
    const lights = lightsNamed(results);
    const named = [
      ...(elevation === null ? [] : [`the first elevation that stripes: ${elevation}°`]),
      ...(lights.length ? [`the lights it names: ${lights.join(', ')}`] : []),
    ];
    expect(failed.map((r) => `${r.title}: ${r.failures.join('\n').slice(0, 2500)}`), `#2033's sweep fails${named.length ? ` (${named.join('; ')})` : ''}`).toEqual([]);
  }, 3_600_000);
});
