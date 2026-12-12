import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const CRITERIA = { admits: '#5442.145006b1', rule: '#5442.1443915c' };
const LIMIT_MS = 10;
const VERDICT_RUNS = 1000;
const IDLE = [4000, 4000, 4000, 4000, 4000];
const WITHIN = [3.1, 3.4, 3.2, 3.3, 3.0];
const OVER = [14.2, 14.6, 14.4, 14.1, 14.5];

type Machine = {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: string | null;
  lowPowerMode: boolean | null;
  thermalState: string | null;
  macosBuild: string | null;
};
type Judged = { status: string; limit: number; runs: number[]; reason?: string };
type Benchmark = {
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Machine | null; idle: number[] }) => Judged;
  fingerprint: () => Machine;
};

const benchmarkPath = fileURLToPath(new URL('../../../scripts/benchmark.mjs', import.meta.url));
const machines = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/machines.json', import.meta.url)), 'utf8')) as {
  reference: Machine[];
  unsupported: Machine[];
  unqualified: Partial<Machine>[];
};

async function loadBenchmark(): Promise<Benchmark> {
  return (await import(pathToFileURL(benchmarkPath).href)) as Benchmark;
}

async function judgeVerdictTiming(machine: Machine | null, runs: number[]): Promise<Judged> {
  const { judgeLimit } = await loadBenchmark();
  return judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, idle: IDLE });
}

function describeMachine(machine: Partial<Machine> | null): string {
  return JSON.stringify(machine);
}

describe(`a verdict from ${VERDICT_RUNS} runs, timed under ${LIMIT_MS} ms, is judged on each of the four reference Macs`, () => {
  it(`${CRITERIA.admits} each of the four reference Macs on mains power, Low Power Mode off and thermal state nominal admits its readings: within 10 ms is PASS, all well over is FAIL`, async () => {
    expect(machines.reference.map((machine) => machine.model)).toEqual(['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1']);
    for (const machine of machines.reference) {
      expect((await judgeVerdictTiming(machine, WITHIN)).status, `within the limit on ${describeMachine(machine)}`).toBe('PASS');
      expect((await judgeVerdictTiming(machine, OVER)).status, `over the limit on ${describeMachine(machine)}`).toBe('FAIL');
    }
  });

  it(`${CRITERIA.admits} an unsupported model, a reference model with another chip or memory, and this non-Mac host stay INCONCLUSIVE however fast`, async () => {
    for (const machine of machines.unsupported) {
      const judged = await judgeVerdictTiming(machine, WITHIN);
      expect(judged.status, `on ${describeMachine(machine)}`).toBe('INCONCLUSIVE');
      expect(judged.reason, `on ${describeMachine(machine)}`).toMatch(/reference Mac/);
    }
    const { fingerprint } = await loadBenchmark();
    const host = fingerprint();
    if (process.platform !== 'darwin') expect((await judgeVerdictTiming(host, WITHIN)).status, `on this host ${describeMachine(host)}`).toBe('INCONCLUSIVE');
  });
});

describe(`the ${LIMIT_MS} ms limit keeps its timing decision rule and its conditions`, () => {
  it(`${CRITERIA.rule} on battery, in Low Power Mode, off nominal thermal state, or with power, Low Power Mode or thermal state unknown, readings within 10 ms are never a budget PASS on any reference Mac`, async () => {
    for (const reference of machines.reference) {
      for (const condition of machines.unqualified) {
        const machine = { ...reference, ...condition };
        const judged = await judgeVerdictTiming(machine, WITHIN);
        expect(judged.status, `on ${describeMachine(machine)}`).toBe('INCONCLUSIVE');
      }
      const unbuilt = { ...reference, macosBuild: null };
      expect((await judgeVerdictTiming(unbuilt, WITHIN)).status, `with no macOS build on ${describeMachine(unbuilt)}`).toBe('INCONCLUSIVE');
    }
  });

  it(`${CRITERIA.rule} five runs after warm-up decide: all within 10 ms passes, all over by more than the larger of 5% and the spread fails, otherwise INCONCLUSIVE`, async () => {
    const mac = machines.reference.find((machine) => machine.model === 'Mac17,10')!;
    const cases: [string, number[], string][] = [
      ['all five within, one at the limit', [9.6, 9.8, 10, 9.7, 9.9], 'PASS'],
      ['all five over by more than 5% with no spread', [10.6, 10.6, 10.6, 10.6, 10.6], 'FAIL'],
      ['all five over, but within 5%', [10.4, 10.4, 10.4, 10.4, 10.4], 'INCONCLUSIVE'],
      ['all five over by 10%, inside a 20% spread', [11, 11, 11, 11, 13], 'INCONCLUSIVE'],
      ['four within and one over', [9, 9, 9, 9, 11], 'INCONCLUSIVE'],
    ];
    for (const [what, runs, status] of cases) expect((await judgeVerdictTiming(mac, runs)).status, what).toBe(status);
    expect((await judgeVerdictTiming(mac, [3, 3, 3, 3])).status, 'four runs are not five').not.toBe('PASS');
    expect((await judgeVerdictTiming(mac, [3, 3, 3, 3, 3, 3])).status, 'six runs are not five').not.toBe('PASS');
  });
});
