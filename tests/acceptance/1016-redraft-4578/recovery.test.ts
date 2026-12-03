import { describe, expect, it } from 'vitest';
import { CORES, entriesRepo, groups, mustFail, sleep, TOKENS, tokensIn, until } from '../1016/helpers.ts';
import { eachBuildHasItsOwnPipe, NormalPressureWorld, pipeGiven } from './helpers.ts';
import { poolPipeOf, tokensAcross } from './pipes.ts';

const AC3 = 'AC3 #1016.4d1dc510';
const A_TAKES = 6;
const B_TAKES = 2;
const REFILL_MS = 2000;
const WHILE_B_RUNS_MS = 3000;

interface Read { ms: number; pool: number; b: number }
interface Recovery { pool: string; given: Record<string, string>; before: Read; whileRunning: Read[]; refill: { ms: number; pool: number }[]; refilledMs?: number; bExit?: number | null }

async function killABesideB(plant?: string): Promise<Recovery> {
  const w = new NormalPressureWorld({ cores: CORES, ...(plant ? { plant } : {}) });
  await w.startHub();
  try {
    const repo = entriesRepo(w);
    const pool = poolPipeOf(w.root);
    const a = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'A', DH1016_TAKE: String(A_TAKES) });
    await until(() => Boolean(w.mark('A', 'held')) || a.finished(), 120_000);
    const b = w.lease(['--', 'holder'], repo, { DH1016_LABEL: 'B', DH1016_TAKE: String(B_TAKES) });
    await until(() => Boolean(w.mark('B', 'held')) || b.finished(), 120_000);
    const markA = w.mark('A', 'held');
    const markB = w.mark('B', 'held');
    const pipeA = pipeGiven(markA, '`deep lease -- holder` (A)', a.output());
    const pipeB = pipeGiven(markB, '`deep lease -- holder` (B)', b.output());
    expect([markA!.held, markB!.held], `A must hold ${A_TAKES} tokens and B ${B_TAKES}, read from the pipes they were given: ${a.output()} ${b.output()}`).toEqual([A_TAKES, B_TAKES]);
    groups.add(Number(markA!.pgid));
    groups.add(Number(markB!.pgid));
    const [poolBefore, bBefore] = tokensAcross([pool, pipeB]);
    const before = { ms: 0, pool: poolBefore!, b: bBefore! };

    process.kill(-Number(markA!.pgid), 'SIGKILL');
    await Promise.race([a.done, sleep(60_000)]);
    const t0 = Date.now();
    const whileRunning: Read[] = [];
    while (Date.now() - t0 <= WHILE_B_RUNS_MS) {
      const [inPool, inB] = tokensAcross([pool, pipeB]);
      whileRunning.push({ ms: Date.now() - t0, pool: inPool!, b: inB! });
      await sleep(250);
    }

    w.go('B');
    const bEnd = await Promise.race([b.done, sleep(60_000).then(() => undefined)]);
    const t1 = Date.now();
    const refill: { ms: number; pool: number }[] = [];
    let refilledMs: number | undefined;
    while (Date.now() - t1 <= REFILL_MS + 3000) {
      const inPool = tokensIn(pool);
      refill.push({ ms: Date.now() - t1, pool: inPool });
      if (inPool === TOKENS) { refilledMs = Date.now() - t1; break; }
      await sleep(200);
    }
    const shown = (x: Read) => `+${x.ms} ms pool ${x.pool} + B's pipe ${x.b}`;
    console.log(`AC3 ${plant ?? 'as built'}: with A (${A_TAKES}) and B (${B_TAKES}) holding, ${shown(before)}; after A's SIGKILL, while B ran: ${whileRunning.map(shown).join(', ')}; after B ended, the pool's pipe: ${refill.map((x) => `+${x.ms} ms ${x.pool}`).join(', ')}`);
    return { pool, given: { A: pipeA, B: pipeB }, before, whileRunning, refill, ...(refilledMs !== undefined ? { refilledMs } : {}), bExit: bEnd?.code ?? null };
  } finally {
    await w.stopHub();
  }
}

function neverMoreThanThePoolInFlight(r: Recovery): void {
  r.whileRunning.forEach((x, i) => {
    const inFlight = x.pool + x.b + B_TAKES;
    expect(inFlight <= TOKENS, `sample ${i + 1} (+${x.ms} ms after A's kill, B still running): ${x.pool} tokens in the pool's pipe, ${x.b} in B's own pipe and ${B_TAKES} held by B put ${inFlight} jobs in flight, more than the pool's ${TOKENS}`).toBe(true);
  });
}

function poolPipeFullWithinTwoSecondsOnceNoneRuns(r: Recovery): void {
  expect(r.bExit, 'B, let end, must exit 0').toBe(0);
  expect(r.refilledMs !== undefined && r.refilledMs <= REFILL_MS, `once no leased command runs, the pool's pipe must hold all ${TOKENS} tokens again within ${REFILL_MS} ms: ${r.refill.map((x) => `+${x.ms} ms ${x.pool}`).join(', ')}`).toBe(true);
}

describe(`${AC3} recovery after a kill, each build on a pipe of its own (blind redraft for #4578)`, () => {
  it(`${AC3} a build killed with SIGKILL while it holds tokens: while another leased build runs the pool's pipe, its pipe and what it holds never pass 11; once none runs the pool's pipe holds all 11 tokens again within 2 s`, async () => {
    const r = await killABesideB();
    neverMoreThanThePoolInFlight(r);
    eachBuildHasItsOwnPipe(r.pool, r.given);
    poolPipeFullWithinTwoSecondsOnceNoneRuns(r);
  }, 600_000);

  it(`${AC3} (wrong program) a pool topped up to its count while a build runs (DEEP_HUB_PLANT=refills-while-running) puts more than 11 jobs in flight and fails, naming the sample`, async () => {
    const r = await killABesideB('refills-while-running');
    await mustFail('refills-while-running', () => neverMoreThanThePoolInFlight(r), ['sample', `more than the pool's ${TOKENS}`]);
  }, 600_000);
});
