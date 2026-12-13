import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { verdict as thisVerdict, type ClaimInput, type Run } from '../../../packages/verdicts/src/index.ts';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { check, claim, commitOf, mulberry32, pick, requirement, reqId, run } from '../28/helpers.ts';

const LIMIT_MS = 10;
const RUNS = 1_000;
const CHECKS = 10;
const EARLIER_COMMITS = 19;
const WARM = 50;
const PAIRS_A_RUN = 20;
const RUN_SPAN_MS = 200;
const REGRESSION = 1.5;
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

type VerdictOf = (input: ClaimInput) => { checks: unknown[] };

function claimOfThousandRuns(): ClaimInput {
  const rng = mulberry32(28);
  const earlier = Array.from({ length: EARLIER_COMMITS }, (_, k) => commitOf(`earlier ${k}`));
  const checks = Array.from({ length: CHECKS }, (_, k) => check(`check${k}`, { covers: [reqId(k + 1)] }));
  const runs: Run[] = [];
  for (const c of checks) {
    for (const commit of earlier) for (let k = 0; k < 5; k++) runs.push(run(c, commit, pick(rng, ['passed', 'passed', 'passed', 'failed'] as const)));
    for (let k = 0; k < 5; k++) runs.push(run(c, claim().commit, 'passed'));
  }
  return claim({
    requirements: checks.map((_, k) => requirement(k + 1)),
    checks,
    runs,
    changes: earlier.map((from) => ({ from, paths: ['docs/notes.md'] })),
  });
}

const git = (...args: string[]): string => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const temporary: string[] = [];

async function mergeBaseVerdict(): Promise<{ commit: string; verdict: VerdictOf }> {
  const commit = git('merge-base', 'HEAD', 'main');
  const folder = mkdtempSync(join(tmpdir(), 'deep-28-5442-'));
  temporary.push(folder);
  const side = join(folder, 'base');
  git('worktree', 'add', '--detach', side, commit);
  const modules = join(side, 'node_modules');
  mkdirSync(join(modules, '@deepbuild'), { recursive: true });
  for (const entry of readdirSync(join(ROOT, 'node_modules'))) if (entry !== '@deepbuild') symlinkSync(join(ROOT, 'node_modules', entry), join(modules, entry));
  for (const name of readdirSync(join(side, 'packages'))) symlinkSync(join(side, 'packages', name), join(modules, '@deepbuild', name));
  const engine = await import(pathToFileURL(join(side, 'packages/verdicts/src/engine.ts')).href);
  return { commit, verdict: engine.verdict as VerdictOf };
}

afterAll(() => {
  for (const folder of temporary) {
    try { git('worktree', 'remove', '--force', join(folder, 'base')); } catch {}
    rmSync(folder, { recursive: true, force: true });
  }
}, 120_000);

const timed = (verdict: VerdictOf, input: ClaimInput): number => {
  const start = performance.now();
  verdict(input);
  return performance.now() - start;
};
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

describe('#28.2ab958de a verdict from 1,000 runs is computed in under 10 ms on the reference Mac, compared with the merge base', () => {
  it('#28.2ab958de five runs of a verdict over a claim of 1,000 runs are each under 10 ms at p50, and not more than 50% above the merge base', async (ctx: TestContext) => {
    const input = claimOfThousandRuns();
    expect(input.runs).toHaveLength(RUNS);
    expect(thisVerdict(input).checks).toHaveLength(CHECKS);
    const base = await mergeBaseVerdict();
    expect(base.verdict(input).checks).toHaveLength(CHECKS);

    for (let k = 0; k < WARM; k++) { thisVerdict(input); base.verdict(input); }
    const runs: number[] = [], baseRuns: number[] = [], idle: (number | null)[] = [], loads: number[] = [];
    for (let r = 0; r < 5; r++) {
      const mark = idleMark();
      const start = performance.now();
      const mine: number[] = [], theirs: number[] = [];
      for (let pair = 0; pair < PAIRS_A_RUN || performance.now() - start < RUN_SPAN_MS; pair++) {
        if (pair % 2) { theirs.push(timed(base.verdict, input)); mine.push(timed(thisVerdict, input)); }
        else { mine.push(timed(thisVerdict, input)); theirs.push(timed(base.verdict, input)); }
      }
      idle.push(idleSince(mark));
      loads.push(loadavg()[0]!);
      runs.push(median(mine));
      baseRuns.push(median(theirs));
    }

    const machine = fingerprint();
    const result = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, idle, loads: loads.map((l) => ({ start: l, end: l })) });
    const shown = [
      `this checkout p50 a run: ${runs.map((x) => x.toFixed(3)).join(', ')} ms`,
      `merge base ${base.commit.slice(0, 12)} p50 a run: ${baseRuns.map((x) => x.toFixed(3)).join(', ')} ms`,
      `idle cores a run (thousandths): ${idle.join(', ')}; 1-min load ${loads.map((l) => l.toFixed(1)).join(', ')} on ${cpus().length} cores`,
      `machine: ${JSON.stringify(machine)}`,
      `judged: ${result.status}${result.reason ? ` (${result.reason})` : ''}`,
    ].join('\n');
    console.log(shown);
    if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE, a reading and not a budget result:\n${shown}`);
    expect(result.status, shown).toBe('PASS');
    expect(median(runs), shown).toBeLessThanOrEqual(REGRESSION * median(baseRuns));
  }, 600_000);
});
