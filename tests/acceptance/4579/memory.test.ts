import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4579.21915877';
const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const ROUTE = fileURLToPath(new URL('./route-store.mjs', import.meta.url));
const WHOLE_BUFFER = fileURLToPath(new URL('./whole-buffer-store.mjs', import.meta.url));
const RUNS = 5;
const ALLOWANCE = 16 * 1024 * 1024;

function onMacOS(): void {
  if (process.platform !== 'darwin') throw Error(`BLOCKED: the peak memory footprint of /usr/bin/time -l is read on macOS only; this is ${process.platform}`);
}

function peakFootprint(task: string, store?: string): number {
  const run = spawnSync('/usr/bin/time', ['-l', process.execPath, 'benchmarks/evidence.mjs', task], {
    cwd: CHECKOUT, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
    env: store ? { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${ROUTE}`.trim(), ACCEPTANCE_4579_STORE: store } : process.env,
  });
  const said = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  expect(run.status, `/usr/bin/time -l node benchmarks/evidence.mjs ${task} exits 0:\n${said.slice(-2000)}`).toBe(0);
  const found = /(\d+)\s+peak memory footprint/.exec(run.stderr ?? '');
  expect(found, `/usr/bin/time -l reports a peak memory footprint for ${task}:\n${said.slice(-2000)}`).not.toBeNull();
  return Number(found![1]);
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

function medianFootprints(store?: string): { redact: number; baseline: number; redacts: number[]; baselines: number[] } {
  const redacts: number[] = [];
  const baselines: number[] = [];
  for (let n = 0; n < RUNS; n++) {
    redacts.push(peakFootprint('redact-8mb', store));
    baselines.push(peakFootprint('redact-8mb-baseline', store));
  }
  return { redact: median(redacts), baseline: median(baselines), redacts, baselines };
}

it(`${AC} on macOS the median of 5 peak memory footprints of redact-8mb is at most 16 MiB above the median of 5 of redact-8mb-baseline`, () => {
  onMacOS();
  const read = medianFootprints();
  expect(read.redact - read.baseline, `redact-8mb ${JSON.stringify(read.redacts)}, redact-8mb-baseline ${JSON.stringify(read.baselines)}`).toBeLessThanOrEqual(ALLOWANCE);
}, 600_000);

it(`${AC} a planted store whose text() sink holds the whole input and scrubs it at close() reads more than 16 MiB above redact-8mb-baseline on the same check`, () => {
  onMacOS();
  const read = medianFootprints(WHOLE_BUFFER);
  expect(read.redact - read.baseline, `planted redact-8mb ${JSON.stringify(read.redacts)}, redact-8mb-baseline ${JSON.stringify(read.baselines)}`).toBeGreaterThan(ALLOWANCE);
}, 600_000);
