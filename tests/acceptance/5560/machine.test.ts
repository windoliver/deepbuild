import { describe, expect, test } from 'vitest';
import {
  AC1, expectInconclusiveNamingMachine, fingerprintOnMains, loadBenchmark, onReferenceList, readyToMeasure, type Fingerprint,
} from './helpers.ts';

describe(`${AC1} the machine check for drawn readings judges the machine alone`, () => {
  test(`${AC1} every reference Mac on mains power, Low Power Mode off and thermal state nominal passes with no idle readings`, async () => {
    const { judgeMachine, references } = await loadBenchmark();
    for (const reference of references) {
      const judged = judgeMachine(fingerprintOnMains(reference));
      expect(judged.status, `${reference.name}: ${JSON.stringify(judged)}`).toBe('PASS');
    }
  });

  test(`${AC1} a machine off the reference list, or a reference Mac off mains power, is INCONCLUSIVE naming its model, chip and memory`, async () => {
    const { judgeMachine, references } = await loadBenchmark();
    const first = references[0]!;
    const offList: Fingerprint[] = [
      { ...fingerprintOnMains(first), memoryBytes: first.memoryBytes * 2 },
      { ...fingerprintOnMains(first), chip: `${first.chip} Ultra` },
      { ...fingerprintOnMains(first), model: 'Mac14,2', chip: 'Apple M2', memoryBytes: 8 * 2 ** 30 },
    ];
    for (const machine of offList) {
      expect(onReferenceList(references, machine), JSON.stringify(machine)).toBe(false);
      expectInconclusiveNamingMachine(judgeMachine(machine), machine);
    }
    for (const reference of references) {
      const onBattery: Fingerprint = { ...fingerprintOnMains(reference), power: 'battery' };
      expectInconclusiveNamingMachine(judgeMachine(onBattery), onBattery);
    }
  });

  test(`${AC1} judging this machine by default agrees with its fingerprint against the reference list and never passes off it`, async () => {
    const { judgeMachine, fingerprint, references } = await loadBenchmark();
    const machine = fingerprint();
    const judged = judgeMachine();
    if (onReferenceList(references, machine) && readyToMeasure(machine)) expect(judged.status, JSON.stringify({ machine, judged })).toBe('PASS');
    else expectInconclusiveNamingMachine(judged, machine);
  });
});
