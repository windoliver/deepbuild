import { describe, expect, it } from 'vitest';
import { AC3, entriesRepo, groups, joined, mustFail, sleep, until, workersOf, World } from './helpers.ts';

const CORES = 18;
const TOKENS = CORES - 1;
const CAP = 8;
const GRANT_MS = 30_000;

interface Share { workers?: number; argv: unknown; buildYHeld: boolean; buildYWaited: string[]; runnerStillRan: boolean; outputs: string }

async function runnerBesideTwoBuilds(plant?: string): Promise<Share> {
  const w = new World({ cores: CORES, normalPressure: true, ...(plant ? { plant } : {}) });
  w.installHoldingRunner();
  await w.startHub();
  try {
    const repo = entriesRepo(w);
    const x = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'X', DH1016_TAKE: '1' });
    await until(() => Boolean(w.mark('X', 'held')) || x.finished(), 120_000);
    const markX = w.mark('X', 'held');
    joined(markX, '`deep lease -- holder` (X)');
    groups.add(Number(markX!.pgid));
    const runner = w.lease(['--', 'npm', 'test'], repo, { DH1016_LABEL: 'runner' });
    await until(() => Boolean(w.mark('runner', 'ran')) || runner.finished(), 120_000);
    const argv = w.mark('runner', 'ran')?.argv ?? null;
    const y = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'Y', DH1016_TAKE: '1' });
    const buildYHeld = await until(() => Boolean(w.mark('Y', 'held')) || y.finished(), GRANT_MS, 50);
    const markY = w.mark('Y', 'held');
    if (markY) groups.add(Number(markY.pgid));
    const runnerStillRan = !runner.finished() && !w.mark('runner', 'done');
    const buildYWaited = y.output().split('\n').filter((l) => /deep lease: waiting/.test(l));
    const workers = workersOf(argv);
    const s: Share = { ...(workers !== undefined ? { workers } : {}), argv, buildYHeld: buildYHeld && Boolean(markY), buildYWaited, runnerStillRan, outputs: `X: ${x.output()} || runner: ${runner.output()} || Y: ${y.output()}` };
    console.log(`AC3 ${plant ?? 'as built'}: ${TOKENS} tokens; beside build X the \`jobs: n\` runner got ${JSON.stringify(argv)}; build Y ${s.buildYHeld ? 'held its token' : `not granted within ${GRANT_MS} ms`} while the runner ${runnerStillRan ? 'still ran' : 'had ended'}${buildYWaited.length ? `; Y printed: ${buildYWaited.join(' | ')}` : ''}`);
    w.go('all');
    await Promise.race([Promise.all([x.done, runner.done, y.done]), sleep(60_000)]);
    return s;
  } finally {
    await w.stopHub();
  }
}

function fairShare(s: Share): void {
  expect(s.argv, `\`deep lease -- npm test\` must start its runner: ${s.outputs}`).not.toBeNull();
  expect(s.workers, `the runner must be given its worker count with --maxWorkers: it got ${JSON.stringify(s.argv)}`).toBeDefined();
  expect(s.workers! >= 1 && s.workers! <= CAP, `beside a running build, a \`jobs: n\` runner on ${CORES} cores (${TOKENS} tokens) took ${s.workers} workers (${JSON.stringify(s.argv)}); it may take at most ${CAP}`).toBe(true);
}

function concurrentBuildRunsAtOnce(s: Share): void {
  expect(s.runnerStillRan, `the runner must still hold its workers while build Y starts: ${s.outputs}`).toBe(true);
  expect(s.buildYHeld && s.buildYWaited.length === 0, `a build started beside the runner must run at once, without waiting for a job token: ${s.buildYHeld ? 'it held one' : `not granted within ${GRANT_MS} ms`}${s.buildYWaited.length ? `, and printed ${s.buildYWaited.join(' | ')}` : ''}`).toBe(true);
}

describe(`${AC3} a \`jobs: n\` runner takes a fair share of the pool`, () => {
  it(`${AC3} on an 18-core host (17 tokens), a \`jobs: n\` runner started beside a build takes at most 8 workers, and a second build started beside it runs at once`, async () => {
    const s = await runnerBesideTwoBuilds();
    fairShare(s);
    concurrentBuildRunsAtOnce(s);
  }, 600_000);

  it(`${AC3} (wrong program) a runner whose worker count is every free token (DEEP_HUB_PLANT=runner-takes-every-token) fails`, async () => {
    const s = await runnerBesideTwoBuilds('runner-takes-every-token');
    await mustFail('runner-takes-every-token', () => fairShare(s), ['it may take at most 8']);
  }, 600_000);
});
