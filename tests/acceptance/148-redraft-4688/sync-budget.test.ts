import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { AGENTS, YOURS, answer, bench, blocked, call, factsOf, isNetworkCall, netEntries, pinLoad, seedYours, server, settled, start, unfit, world, type Load, type Obj } from './helpers.ts';

const ID = '#148.b1b5d323';
const LIMIT_MS = 1000;
const RUNS = 5;

it('#148.b1b5d323 a sync of one MCP server across five agents, from its plan to complete, takes under 1 s in five runs after a warm-up and makes no network call', async (ctx) => {
  const b = await bench();
  const machine = b.fingerprint();
  const w = world();
  const facts = factsOf(w);
  seedYours(facts);
  await start(w);
  const hubPid = w.hub!.child.pid!;
  const pin = pinLoad();
  try {
    const sync = async (name: string): Promise<{ ms: number; sync: Obj; files: string[] }> => {
      const t0 = performance.now();
      const proposed = await call(w, 'agents.propose', { via: 'app', agents: [...AGENTS], server: server(name) });
      expect(proposed.error, `FAIL: agents.propose for ${name} across ${AGENTS.join(', ')} was refused: ${JSON.stringify(proposed.error)}`).toBeUndefined();
      const plan = proposed.result!;
      await answer(w, String(plan.ask), 'apply');
      const done = await settled(w, String(plan.sync));
      const ms = performance.now() - t0;
      expect(done?.status, `FAIL: ${plan.sync} for ${name} ends ${String(done?.status)}${done?.reason ? `: ${String(done.reason)}` : ''}, not complete`).toBe('complete');
      return { ms, sync: done!, files: ((plan.files as Obj[] | undefined) ?? []).map((f) => String(f.path)) };
    };
    const holds = (name: string, files: string[]): void => {
      expect([...files].sort(), `FAIL: the plan for ${name} writes one file per agent, each agent's own`).toEqual(facts.map((f) => f.file).sort());
      for (const f of facts) {
        const text = readFileSync(f.file, 'utf8');
        expect(text.includes(name), `FAIL: ${f.file}, ${f.id}'s own config, holds no entry for ${name} after its sync`).toBe(true);
        expect(text.includes(`mine-${YOURS - 1}`), `FAIL: ${f.file} lost your own entries in the sync of ${name}`).toBe(true);
      }
    };

    const from = Date.now();
    const warm = await sync('budget-warm');
    holds('budget-warm', warm.files);
    console.log(`${ID} warm-up: ${warm.ms.toFixed(1)} ms, not judged`);

    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const name = `budget-${k}`;
      const start = pin.read();
      const mark = b.idleMark();
      const run = await sync(name);
      idle.push(b.idleSince(mark));
      loads.push({ start, end: pin.read() });
      runs.push(run.ms);
      holds(name, run.files);
      expect((run.sync.refused as unknown[] | undefined) ?? [], `FAIL: ${name} was refused for an agent`).toEqual([]);
      console.log(`${ID} run ${k}: ${run.ms.toFixed(1)} ms, idle ${String(idle[k - 1])} thousandths of a core, one-minute load ${start} at its start and ${loads[k - 1]!.end} at its end (planted above the ${pin.cores} cores)`);
    }
    const to = Date.now();

    const watched = netEntries(w);
    const loaded = watched.filter((e) => e.kind === 'loaded' && e.pid === hubPid);
    if (!loaded.some((e) => e.thread === 0) || !loaded.some((e) => e.thread !== 0)) blocked(`the network watch didn't load in the hub's main thread and a worker thread, so a call could go unseen: ${JSON.stringify(loaded)}`);
    const calls = watched.filter((e) => isNetworkCall(e) && e.at >= from && e.at <= to);
    console.log(`${ID} network calls from the hub and the answers over the six syncs: ${calls.length ? JSON.stringify(calls) : 'none'}`);
    expect(calls, `FAIL: the syncs made network calls: ${JSON.stringify(calls).slice(0, 2000)}`).toEqual([]);

    const verdict = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const line = `${ID} sync across five agents: ${verdict.status} ${runs.map((r) => r.toFixed(1)).join(', ')} ms against ${LIMIT_MS} ms; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(line);
    if (verdict.status === 'BLOCKED') blocked(line);
    expect(verdict.status, `FAIL: ${line}`).not.toBe('FAIL');
    const off = unfit(b, machine);
    if (off) ctx.skip(`INCONCLUSIVE: off a fit reference Mac (${off}): ${line}`);
    if (idle.some((cores) => cores === null || cores < 1000)) ctx.skip(`INCONCLUSIVE: a run left under one core idle or its cores weren't read: ${line}`);
    expect(verdict.reason ?? '', `FAIL: on a fit reference Mac with every run leaving a core or more idle, the judge called the runs a reading off the reference Macs: ${line}`).not.toContain('a reading, not a budget result');
    if (verdict.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${line}`);
    expect(verdict.status, `FAIL: on a fit reference Mac with every run leaving a core or more idle, the judge read ${verdict.status}, not PASS: ${line}`).toBe('PASS');
  } finally {
    pin.restore();
  }
}, 600_000); // deadline: a hub start and six syncs of five files take seconds; ten minutes means something hangs
