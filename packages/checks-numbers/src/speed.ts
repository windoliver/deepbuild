import { execFileSync } from 'node:child_process';
import type { CheckContext, Failure } from '@deepbuild/conformance';
import type { TimingReport } from '@deepbuild/verdicts';
import type { Side, SpeedClaim, SpeedPlant, SpeedResult, Toolchain } from './types.js';

const MIN_MARGIN = 0.05;
const REPEATS = 5;
const MS_PER_UNIT: Record<string, number> = { ns: 1e-6, 'µs': 1e-3, 'μs': 1e-3, us: 1e-3, ms: 1, s: 1000 };

/** Why the baseline can't be timed against: none named, a library with no pinned release, or a commit the checkout lacks. */
function unresolved(claim: SpeedClaim, ctx: CheckContext, plant?: SpeedPlant): string | null {
  const b = claim.timing.baseline as Partial<{ commit: string; library: string; release: string }> | undefined;
  if (b?.commit) {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', `${b.commit}^{commit}`], { cwd: ctx.checkout, stdio: 'ignore' });
      return null;
    } catch {
      return `the baseline commit ${b.commit} doesn't resolve in the checkout`;
    }
  }
  if (b?.library) return b.release || plant === 'library-baseline' ? null : `the baseline names the library ${b.library} with no pinned release or commit`;
  return 'the timing check names no baseline';
}

/** How a side's toolchain and machine differ from what the check names, each in words. */
function offToolchain(name: 'baseline' | 'change', side: Side, claim: SpeedClaim): string[] {
  const want = claim.timing.toolchain[name];
  const ran = side.toolchain();
  const off = (Object.keys(want) as (keyof Toolchain)[]).filter((k) => ran[k] !== want[k])
    .map((k) => `the ${name} side ran with ${k} ${ran[k]}, where the check names ${want[k]}`);
  if (side.machine() !== claim.timing.machine) off.push(`the ${name} side ran on ${side.machine()}, where the check names ${claim.timing.machine}`);
  return off;
}

function targetOf(stated: string) {
  const duration = /^(\d+(?:\.\d+)?)\s*(ns|[µμu]s|ms|s)\s+at\s+/i.exec(stated);
  if (duration) return { kind: 'duration', limit: Number(duration[1]) * MS_PER_UNIT[duration[2]!.toLowerCase()]! } as const;
  const factor = /^(\d+(?:\.\d+)?)\s*[×x]/i.exec(stated);
  return { kind: 'factor', limit: Number(factor?.[1]) } as const;
}

export async function checkSpeed(claim: SpeedClaim, sides: { baseline: Side; change: Side }, ctx: CheckContext, plant?: SpeedPlant): Promise<SpeedResult> {
  const warm = claim.timing.warm === true;
  const repeats = { baseline: [] as number[], change: [] as number[] };
  const result = (outcome: SpeedResult['outcome'], timing: TimingReport, failures: Failure[] = []): SpeedResult =>
    ({ outcome, testsRun: repeats.change.length ? 1 : 0, failures, evidence: [], read: [], mask: null, timing, repeats });
  const missing = unresolved(claim, ctx, plant);
  if (missing) return result('uncounted', { outcome: 'INVALID', reasons: [missing], warm });
  if (claim.timing.repeats !== REPEATS) {
    return result('uncounted', { outcome: 'INVALID', reasons: [`the timing check needs ${REPEATS} repeats a side, got ${claim.timing.repeats}`], warm });
  }
  const target = targetOf(claim.stated.trim());
  if (!Number.isFinite(target.limit) || target.limit <= 0) {
    return result('uncounted', { outcome: 'INVALID', reasons: [`"${claim.stated}" needs a positive speedup or duration`], warm });
  }

  const unflushed: string[] = [];
  const named = [['baseline', sides.baseline], ['change', sides.change]] as const;
  for (const [, side] of named) await side.warmUp();
  for (let i = 1; i <= REPEATS; i++) {
    for (const [name, side] of named) {
      if (!(await side.flush()) && !warm) unflushed.push(`repeat ${i} of the ${name} side ran without its caches flushed, and the check declares no warm caches`);
      const started = performance.now();
      await side.work();
      const elapsed = performance.now() - started;
      if (!Number.isFinite(elapsed) || elapsed <= 0) {
        return result('uncounted', { outcome: 'INVALID', reasons: [`repeat ${i} of the ${name} side measured ${elapsed} ms`], warm });
      }
      repeats[name].push(elapsed);
    }
  }
  if (unflushed.length) return result('uncounted', { outcome: 'INVALID', reasons: unflushed, warm });
  const off = plant === 'any-toolchain' ? [] : named.flatMap(([name, side]) => offToolchain(name, side, claim));
  if (off.length) return result('uncounted', { outcome: 'reading', reasons: off, warm });

  const duration = target.kind === 'duration';
  const values = duration ? repeats.change : repeats.baseline.map((b, i) => b / repeats.change[i]!);
  const overflow = values.findIndex((value) => !Number.isFinite(value));
  if (overflow >= 0) {
    const reason = `repeat ${overflow + 1} produced an infinite speedup (baseline ${repeats.baseline[overflow]} ms, change ${repeats.change[overflow]} ms)`;
    return result('uncounted', { outcome: 'INVALID', reasons: [reason], warm });
  }
  const timing: TimingReport = { outcome: 'counts', reasons: [], warm };
  const { limit } = target;
  if (values.every((v) => duration ? v <= limit : v >= limit)) return result('passed', timing);

  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const margin = Math.max(MIN_MARGIN, (sorted.at(-1)! - sorted[0]!) / median);
  const missed = values.every((v) => duration ? v > limit * (1 + margin) : v < limit * (1 - margin));
  if (!missed) return result('uncounted', timing);

  const shown = values.map((v) => duration ? `${v.toPrecision(4)} ms` : `${v.toFixed(2)}×`).join(', ');
  const threshold = duration ? `${limit} ms` : `${limit}×`;
  const message = `"${claim.stated}": every repeat misses ${threshold} by more than the ${(margin * 100).toFixed(0)}% margin (${shown})`;
  return result('failed', timing, [{ test: `speed: ${claim.stated}`, file: '', line: 1, stack: null, assertion: true, message }]);
}
