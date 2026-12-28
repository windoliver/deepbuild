import { join, resolve } from 'node:path';
import { expect } from 'vitest';

export const REPO = resolve(import.meta.dirname, '../../..');
export const AC1 = '#5560.e4e0f9f5';

export interface Fingerprint {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: 'ac' | 'battery' | null;
  lowPowerMode: boolean | null;
  thermalState: 'nominal' | 'fair' | 'serious' | 'critical' | null;
  macosBuild: string | null;
}

export interface Reference {
  name: string;
  model: string;
  chip: string;
  memoryBytes: number;
  cores: number;
}

export interface MachineJudgement {
  status: string;
  machine?: unknown;
  reason?: string;
}

export interface Benchmark {
  references: Reference[];
  fingerprint(): Fingerprint;
  judgeMachine(fingerprint?: Fingerprint): MachineJudgement;
}

export async function loadBenchmark(): Promise<Benchmark> {
  const module = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Partial<Benchmark>;
  expect(typeof module.judgeMachine, 'scripts/benchmark.mjs exports judgeMachine(fingerprint?)').toBe('function');
  expect(Array.isArray(module.references) && module.references.length > 0, 'scripts/benchmark.mjs exports references').toBe(true);
  return module as Benchmark;
}

export const fingerprintOnMains = (reference: Pick<Reference, 'model' | 'chip' | 'memoryBytes'>): Fingerprint => ({
  model: reference.model,
  chip: reference.chip,
  memoryBytes: reference.memoryBytes,
  power: 'ac',
  lowPowerMode: false,
  thermalState: 'nominal',
  macosBuild: '25A354',
});

export const onReferenceList = (references: Reference[], machine: Fingerprint): boolean =>
  references.some((reference) => reference.model === machine.model && reference.chip === machine.chip && reference.memoryBytes === machine.memoryBytes);

export const readyToMeasure = (machine: Fingerprint): boolean =>
  machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

export function namesMemory(reason: string, memoryBytes: number): boolean {
  const gigabytes = memoryBytes / 2 ** 30;
  return reason.includes(String(memoryBytes)) || new RegExp(`\\b${gigabytes}\\s?GB\\b`).test(reason);
}

export function expectInconclusiveNamingMachine(judged: MachineJudgement, machine: Fingerprint): void {
  expect(judged.status, JSON.stringify(judged)).toBe('INCONCLUSIVE');
  const reason = judged.reason ?? '';
  expect(typeof judged.reason, 'an INCONCLUSIVE machine check gives its reason').toBe('string');
  if (machine.model !== null) expect(reason, 'the reason names the model').toContain(machine.model);
  if (machine.chip !== null) expect(reason, 'the reason names the chip').toContain(machine.chip);
  if (machine.memoryBytes !== null) expect(namesMemory(reason, machine.memoryBytes), `the reason names ${machine.memoryBytes} bytes of memory: ${reason}`).toBe(true);
}
