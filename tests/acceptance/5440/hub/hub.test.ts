import { afterAll, describe, expect, it, vi } from 'vitest';
import { addToBase, claimWorld, claimed, cleanup, must, outcomeOf, sayVerdicts, startHub, stopHub, trustRepo, type Ev } from '../../1863/helpers.ts';

vi.setConfig({ testTimeout: 1_200_000 }); // deadline: a hub, a session, two sides of five timed repeats and the hub's 30 s stand on a PASS
afterAll(cleanup, 60_000); // deadline: stopping the worlds' processes by PID

const TIMING_FILE = '.deepbuild/timing/speed.json';
const ENV = 'bench.env';
const MACHINE = 'fixture-machine-1';
const OTHER_MACHINE = 'fixture-machine-2';
const TOOLCHAIN = { compiler: 'sh-1', driver: 'none-1', runtime: 'sleep-1' };
const STARTUP_LIMIT = '20 s at batch 8';
const MISSED_LIMIT = '100 ms at batch 8';

const BENCH = [
  'cd "$(dirname "$0")" || exit 2',
  '. ./bench.env',
  'case "$1" in',
  '  warmup) : ;;',
  '  flush) exit "$FLUSH" ;;',
  '  work) sleep "$DELAY" ;;',
  `  report) printf '{"toolchain":${JSON.stringify(TOOLCHAIN)},"machine":"%s"}\\n' "$MACHINE" ;;`,
  '  *) exit 2 ;;',
  'esac',
  '',
].join('\n');

interface Fixture { flush?: number; baseline?: Record<string, string> }
const files = (o: Fixture): Record<string, string> => ({
  'bench.sh': BENCH,
  [ENV]: `DELAY=0\nFLUSH=${o.flush ?? 0}\nMACHINE=${MACHINE}\nSTEP=1\n`,
  [TIMING_FILE]: `${JSON.stringify({
    repeats: 5, machine: MACHINE, toolchain: { baseline: TOOLCHAIN, change: TOOLCHAIN },
    ...(o.baseline ? { baseline: o.baseline } : {}),
    warmup: 'sh bench.sh warmup', flush: 'sh bench.sh flush', work: 'sh bench.sh work', report: 'sh bench.sh report',
  }, null, 2)}\n`,
});
const STEP = { file: ENV, from: 'STEP=1', to: 'STEP=2' } as const;
const words = (stated: string): string => `Expired tokens are rejected now, and one batch takes ${stated} (timing check ${TIMING_FILE}).`;

async function judgedClaim(who: string, fixture: Fixture, change: { file: string; from: string; to: string }, stated: string): Promise<{ claim: string; last: Ev; said: string }> {
  const w = addToBase(claimWorld({ files: files(fixture), deliverables: [ENV] }), {});
  await trustRepo(w, true);
  const hub = await startHub(w);
  try {
    const { claim, verdicts } = await claimed(hub, w, who, change, words(stated), 900_000); // deadline: the claim's judging, bounded below the test's own deadline
    must(verdicts.length > 0, `BLOCKED: ${who} ${claim}, stating ${stated}, must be judged: no verdict was recorded`);
    return { claim, last: verdicts.at(-1)!, said: sayVerdicts(verdicts) };
  } finally {
    await stopHub(hub);
  }
}

describe('#5440.80318dd8 a cited absolute duration through a real hub', () => {
  it('#5440.80318dd8 "20 s at batch 8" over a work step of process startup alone is PASS', async () => {
    const { claim, last, said } = await judgedClaim('#5440.80318dd8 startup', {}, STEP, STARTUP_LIMIT);
    expect(outcomeOf(last), `${claim} states ${STARTUP_LIMIT} over five change repeats that only start a process: ${said}`).toBe('PASS');
  });

  it('#5440.80318dd8 "100 ms at batch 8" over a work step of 2 s is FAIL naming the claim', async () => {
    const { claim, last, said } = await judgedClaim('#5440.80318dd8 missed', {}, { file: ENV, from: 'DELAY=0', to: 'DELAY=2' }, MISSED_LIMIT);
    expect(outcomeOf(last), `${claim} states ${MISSED_LIMIT} over five change repeats of 2 s: ${said}`).toBe('FAIL');
    expect(JSON.stringify(last.data), `the FAIL on ${claim} names ${MISSED_LIMIT}`).toContain(MISSED_LIMIT);
  });

  it('#5440.80318dd8 a baseline library with no pinned release stays INVALID', async () => {
    const { claim, last, said } = await judgedClaim('#5440.80318dd8 baseline', { baseline: { library: 'fastspin' } }, STEP, STARTUP_LIMIT);
    expect(outcomeOf(last), `${claim}'s timing check names the library fastspin with no release or commit: ${said}`).toBe('INVALID');
    expect(JSON.stringify(last.data), `the INVALID on ${claim} names the baseline`).toContain('fastspin');
  });

  it('#5440.80318dd8 repeats run without their caches flushed stay INVALID', async () => {
    const { claim, last, said } = await judgedClaim('#5440.80318dd8 cache', { flush: 1 }, STEP, STARTUP_LIMIT);
    expect(outcomeOf(last), `${claim}'s flush step exits 1 on both sides and its check declares no warm caches: ${said}`).toBe('INVALID');
    expect(JSON.stringify(last.data), `the INVALID on ${claim} names the unflushed caches`).toMatch(/flush/);
  });

  it('#5440.80318dd8 a change side on another machine stays INCONCLUSIVE', async () => {
    const { claim, last, said } = await judgedClaim('#5440.80318dd8 machine', {}, { file: ENV, from: `MACHINE=${MACHINE}`, to: `MACHINE=${OTHER_MACHINE}` }, STARTUP_LIMIT);
    expect(outcomeOf(last), `${claim}'s change side reports ${OTHER_MACHINE}, where its check names ${MACHINE}: ${said}`).toBe('INCONCLUSIVE');
    expect(JSON.stringify(last.data), `the INCONCLUSIVE on ${claim} names the other machine`).toContain(OTHER_MACHINE);
  });
});
