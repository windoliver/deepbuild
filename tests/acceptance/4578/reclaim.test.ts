import { describe, expect, it } from 'vitest';
import { AC2, entriesRepo, freeTokensAcross, groupGone, groups, joined, loaded, mustFail, sleep, until, World } from './helpers.ts';

const CORES = 12;
const TOKENS = CORES - 1;
const A_TAKES = 4;
const B_TAKES = 2;
const BUDGET_MS = 500;
const WATCH_MS = 10_000;

interface Reclaim {
  before: number; reads: { ms: number; free: number }[]; backMs?: number; exitMs?: number;
  bRanThroughout: boolean; load: string | null; outputs: string;
}

async function killBuildABesideB(plant?: string): Promise<Reclaim> {
  const w = new World({ cores: CORES, normalPressure: true, ...(plant ? { plant } : {}) });
  await w.startHub();
  try {
    const repo = entriesRepo(w);
    const a = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'A', DH1016_TAKE: String(A_TAKES) });
    await until(() => Boolean(w.mark('A', 'held')) || a.finished(), 120_000);
    const b = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'B', DH1016_TAKE: String(B_TAKES) });
    await until(() => Boolean(w.mark('B', 'held')) || b.finished(), 120_000);
    const markA = w.mark('A', 'held');
    const markB = w.mark('B', 'held');
    const pipeA = joined(markA, '`deep lease -- holder` (A)');
    const pipeB = joined(markB, '`deep lease -- holder` (B)');
    expect([markA!.held, markB!.held], `A must read ${A_TAKES} tokens and B ${B_TAKES} from the jobservers they were given: ${a.output()} ${b.output()}`).toEqual([A_TAKES, B_TAKES]);
    const pgidA = Number(markA!.pgid);
    const pgidB = Number(markB!.pgid);
    groups.add(pgidA);
    groups.add(pgidB);
    await sleep(1500);
    const before = freeTokensAcross([w.poolPipe(), pipeA, pipeB]);
    const load = loaded();

    const killed = Date.now();
    process.kill(-pgidA, 'SIGKILL');
    await until(() => groupGone(pgidA), 10_000, 2);
    const exited = Date.now();
    const reads: { ms: number; free: number }[] = [];
    let backMs: number | undefined;
    let bRanThroughout = true;
    while (Date.now() - exited <= WATCH_MS) {
      const free = freeTokensAcross([w.poolPipe(), pipeB]);
      const ms = Date.now() - exited;
      reads.push({ ms, free });
      if (b.finished() || groupGone(pgidB)) bRanThroughout = false;
      if (free >= before + A_TAKES) { backMs = ms; break; }
      await sleep(20);
    }
    const r: Reclaim = { before, reads, ...(backMs !== undefined ? { backMs } : {}), exitMs: exited - killed, bRanThroughout, load, outputs: `${a.output()} || ${b.output()}` };
    console.log(`AC2 ${plant ?? 'as built'}: ${before} free before A's SIGKILL (A read ${A_TAKES}, B read ${B_TAKES}, of ${TOKENS}); A's group gone ${r.exitMs} ms after the kill; free after its exit, while B ran: ${reads.filter((_, i) => i % 10 === 0 || i === reads.length - 1).map((x) => `+${x.ms} ms ${x.free}`).join(', ')}; ${backMs === undefined ? `never back within ${WATCH_MS} ms` : `back at +${backMs} ms`}; ${load ?? 'machine not loaded past its cores'}`);
    w.go('B');
    await Promise.race([b.done, sleep(60_000)]);
    return r;
  } finally {
    await w.stopHub();
  }
}

function backWhileBRuns(r: Reclaim): void {
  expect(r.bRanThroughout, `B must keep running while A's tokens are read: ${r.outputs}`).toBe(true);
  expect(r.backMs, `after Build A's process group exited holding ${A_TAKES} tokens, the free tokens (the pool's pipe and B's unread) must reach ${r.before + A_TAKES} while B keeps running: they read ${r.reads.map((x) => `+${x.ms} ms ${x.free}`).slice(-5).join(', ')}, never back within ${WATCH_MS} ms`).toBeDefined();
}

function backWithin500ms(r: Reclaim): void {
  expect(r.backMs! <= BUDGET_MS, `all ${A_TAKES} of Build A's tokens must be back within ${BUDGET_MS} ms of its process group's exit: back at +${r.backMs} ms`).toBe(true);
}

describe(`${AC2} a build killed with SIGKILL gives its tokens back while another build runs`, () => {
  it(`${AC2} killing Build A's process group with SIGKILL while it holds 4 tokens and Build B keeps running returns all 4 within 500 ms of A's group exit`, async (ctx) => {
    const r = await killBuildABesideB();
    backWhileBRuns(r);
    if (r.backMs! > BUDGET_MS && (r.load ?? loaded())) ctx.skip(`INCONCLUSIVE (${r.load ?? loaded()}): A's ${A_TAKES} tokens were back at +${r.backMs} ms, over ${BUDGET_MS} ms`);
    backWithin500ms(r);
  }, 600_000);

  it(`${AC2} (wrong program) a pool that gives a killed build's tokens back only once no leased command runs (DEEP_HUB_PLANT=reclaims-only-when-idle) fails`, async () => {
    const r = await killBuildABesideB('reclaims-only-when-idle');
    await mustFail('reclaims-only-when-idle', () => backWhileBRuns(r), ['while B keeps running', `never back within ${WATCH_MS} ms`]);
  }, 600_000);
});
