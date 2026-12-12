import { beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { benchmark, decide, driver, type Load, type Machine, operators, pinned, showRuns, TIMEOUT, unfit, type Verdict } from './helpers.ts';

const ID = '#161.f2821130';
const BOUND = 0.25;
const CAP_MS = 1;
const SIZE: [number, number] = [1920, 1080];
const PX = SIZE[0] * SIZE[1];
const FIT = ['fx.levels@1', 'fx.radial_blur@1', 'fx.turbulent_displace@1', 'fx.curves@1', 'fx.bilateral_blur@1'];
const OVER = ['fx.cell_pattern@1', 'fx.minimax@1', 'fx.selective_color@1', 'fx.bilateral_blur@1', 'fx.cartoon@1'];

interface Cost { measured_ns: number; declared_ns: number | null; p95_ns: number[] }
interface Run { costs: Record<string, Cost>; loadStart: number; loadEnd: number; idle: number | null }
interface Issue { code?: string; ids?: string[]; what?: string }
interface Session { state?: string; issues?: Issue[] }
interface Report { ok: boolean; error?: string; cores: number; records?: Run[]; groups?: { fit?: Session | null; over?: Session | null; error?: string } }

let report: Report;
let machine: Machine;

const declared = (): Map<string, number> => new Map(operators().map((o) => [o.id, o.cost.ns_per_px]));
const groupMs = (ops: string[], cost: (op: string) => number): number => ops.reduce((sum, op) => sum + (cost(op) * PX) / 1e6, 0);

function timed(): { runs: Run[]; loads: Load[]; idle: (number | null)[] } {
  const runs = report.records ?? [];
  if (!report.ok || runs.length !== 5) throw Error(`BLOCKED ${ID}: calibrate gave ${runs.length} of five runs after a warm-up: ${report.error ?? ''}`);
  const loads = runs.map((r) => ({ start: r.loadStart, end: r.loadEnd }));
  pinned(ID, report.cores, loads);
  return { runs, loads, idle: runs.map((r) => r.idle ?? null) };
}

describe(`${ID} Every operator's measured cost is within 25% of its declaration on the reference Mac, and a group naming five of them stays within the figure class's operator budget or is refused naming the top three`, () => {
  beforeAll(async () => {
    report = driver<Report>(ID, 'cost-runs.mjs', [JSON.stringify({ fit: FIT, over: OVER, size: SIZE })]);
    machine = (await benchmark()).fingerprint();
    console.log(`${ID} machine: ${JSON.stringify(machine)}; ${report.cores} cores`);
  },
  // deadline: a release build and six calibrate runs of a few minutes each take well under an hour on a reference Mac; four hours only turns a hang into BLOCKED
  TIMEOUT);

  it(`${ID} each of fx@1's operators, timed in its own pass at 1080p by calibrate, costs within 25% of the ns per px it declares (five runs after a warm-up)`, async (ctx: TestContext) => {
    const costs = declared();
    const { runs, loads, idle } = timed();
    const missing = runs.flatMap((r, k) => [...costs.keys()].filter((op) => !Number.isFinite(r.costs[op]?.measured_ns)).map((op) => `run ${k + 1}: ${op}`));
    expect(missing, `FAIL ${ID} calibrate must measure every one of fx@1's ${costs.size} operators`).toEqual([]);
    showRuns(ID, 'calibrate', runs.map((r) => Object.keys(r.costs).length), 'fx@1 operators measured', loads, idle);
    const { judgeLimit } = await benchmark();
    const verdicts: { name: string; verdict: Verdict }[] = [...costs].map(([op, ns]) => {
      const off = runs.map((r) => Math.abs(r.costs[op]!.measured_ns / ns - 1));
      console.log(`${ID} ${op}: declares ${ns} ns per px; measured ${runs.map((r) => r.costs[op]!.measured_ns.toFixed(4)).join(', ')} ns per px; off by ${off.map((f) => `${(f * 100).toFixed(1)}%`).join(', ')}`);
      return { name: op, verdict: judgeLimit({ limit: BOUND, runs: off, fingerprint: machine, loads, idle }) };
    });
    decide(ctx, ID, "each fx@1 operator's measured cost against its declaration", verdicts, idle, await unfit(machine));
  },
  // deadline: the work is done in beforeAll; this bounds only the judging
  60_000);

  it(`${ID} a 1920 × 1080 figure group naming fx.levels@1, fx.radial_blur@1, fx.turbulent_displace@1, fx.curves@1 and fx.bilateral_blur@1 is admitted and its measured operator time stays within the figure class's 1 ms, and one naming fx.cell_pattern@1, fx.minimax@1, fx.selective_color@1, fx.bilateral_blur@1 and fx.cartoon@1 is refused naming its three costliest`, async (ctx: TestContext) => {
    const costs = declared();
    const top = [...OVER].sort((a, b) => costs.get(b)! - costs.get(a)! || a.localeCompare(b)).slice(0, 3);
    const fitDeclared = groupMs(FIT, (op) => costs.get(op)!);
    const overDeclared = groupMs(OVER, (op) => costs.get(op)!);
    console.log(`${ID} declared: ${FIT.join(', ')} cost ${fitDeclared.toFixed(3)} ms over ${PX} px; ${OVER.join(', ')} cost ${overDeclared.toFixed(3)} ms, the costliest ${top.join(', ')}`);
    if (!(fitDeclared < CAP_MS && overDeclared > CAP_MS)) throw Error(`BLOCKED ${ID}: the groups no longer sit either side of 1 ms by their declarations (${fitDeclared}, ${overDeclared})`);
    const groups = report.groups;
    if (!groups || groups.error || !groups.fit || !groups.over) throw Error(`BLOCKED ${ID}: the live sessions of the two groups didn't answer: ${groups?.error ?? report.error ?? JSON.stringify(groups)}`);
    console.log(`${ID} the group of ${FIT.join(', ')}: ${JSON.stringify(groups.fit).slice(0, 1500)}`);
    console.log(`${ID} the group of ${OVER.join(', ')}: ${JSON.stringify(groups.over).slice(0, 1500)}`);
    expect(groups.fit.state, `FAIL ${ID} the group of ${FIT.join(', ')}, ${fitDeclared.toFixed(3)} ms by its declarations, is within the figure class's 1 ms and must be admitted: ${JSON.stringify(groups.fit.issues).slice(0, 1500)}`).toBe('live');
    expect(groups.over.state, `FAIL ${ID} the group of ${OVER.join(', ')}, ${overDeclared.toFixed(3)} ms by its declarations, is past the figure class's 1 ms and must be refused`).toBe('refused');
    const over = (groups.over.issues ?? []).find((i) => i.code === 'over_budget');
    expect(over?.ids, `FAIL ${ID} the refusal must name the three costliest operators, ${top.join(', ')}: ${JSON.stringify(groups.over.issues).slice(0, 1500)}`).toEqual(top);
    const { runs, loads, idle } = timed();
    const missing = FIT.filter((op) => runs.some((r) => !Number.isFinite(r.costs[op]?.measured_ns)));
    expect(missing, `FAIL ${ID} calibrate must measure every operator of the admitted group`).toEqual([]);
    const measured = runs.map((r) => groupMs(FIT, (op) => r.costs[op]!.measured_ns));
    showRuns(ID, `the admitted group's operator time at ${PX} px`, measured, 'ms', loads, idle);
    const { judgeLimit } = await benchmark();
    const verdict = judgeLimit({ limit: CAP_MS, runs: measured, fingerprint: machine, loads, idle });
    decide(ctx, ID, "the admitted group's measured operator time against the figure class's 1 ms", [{ name: FIT.join(' + '), verdict }], idle, await unfit(machine));
  },
  // deadline: the work is done in beforeAll; this bounds only the judging
  60_000);
});
