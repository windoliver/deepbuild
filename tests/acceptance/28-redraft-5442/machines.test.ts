import { describe, expect, it } from 'vitest';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';

const LIMIT_MS = 10;
const WITHIN = [3.1, 3.4, 3.2, 3.3, 3.5];
const OVER = [14, 15, 14.5, 15.2, 14.8];
const IDLE = [6000, 6000, 6000, 6000, 6000];
const GiB = 2 ** 30;

const QUALIFYING = { power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '26B8119' };
const REFERENCES = {
  'MacBook Pro 16-inch Mac15,7, M3 Pro, 36 GB': { model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * GiB },
  'MacBook Air 13-inch Mac15,12, M3, 16 GB': { model: 'Mac15,12', chip: 'Apple M3', memoryBytes: 16 * GiB },
  'MacBook Pro 16-inch Mac17,10, M5 Max, 64 GB': { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * GiB },
  'MacBook Pro 14-inch Mac18,1, M6, 32 GB': { model: 'Mac18,1', chip: 'Apple M6', memoryBytes: 32 * GiB },
};
const AIR = { ...REFERENCES['MacBook Air 13-inch Mac15,12, M3, 16 GB'], ...QUALIFYING };

const READINGS: Record<string, Record<string, unknown>> = {
  'a non-reference Mac, a MacBook Pro Mac14,6 with an M2 Max and 64 GB': { model: 'Mac14,6', chip: 'Apple M2 Max', memoryBytes: 64 * GiB, ...QUALIFYING },
  'the floor Mac, a MacBook Air MacBookAir10,1 with an M1 and 8 GB': { model: 'MacBookAir10,1', chip: 'Apple M1', memoryBytes: 8 * GiB, ...QUALIFYING },
  'a reference model with another chip, Mac15,12 reporting an M3 Pro': { ...AIR, chip: 'Apple M3 Pro' },
  'a reference model with other memory, Mac15,12 with 8 GB': { ...AIR, memoryBytes: 8 * GiB },
  'a Linux machine, where nothing a Mac reports can be read': { model: null, chip: null, memoryBytes: null, power: null, lowPowerMode: null, thermalState: null, macosBuild: null },
  'a reference Mac on battery power': { ...AIR, power: 'battery' },
  'a reference Mac with Low Power Mode on': { ...AIR, lowPowerMode: true },
  'a reference Mac in thermal state fair': { ...AIR, thermalState: 'fair' },
  'a reference Mac in thermal state serious': { ...AIR, thermalState: 'serious' },
  'a reference Mac whose power source is unknown': { ...AIR, power: null },
  'a reference Mac whose Low Power Mode is unknown': { ...AIR, lowPowerMode: null },
  'a reference Mac whose thermal state is unknown': { ...AIR, thermalState: null },
  'a reference Mac whose macOS build is unknown': { ...AIR, macosBuild: null },
};

const judged = (machine: unknown, runs: number[]) => judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, idle: IDLE });

describe('#28.2ab958de which machines a timing budget of 10 ms counts on', () => {
  for (const [name, hardware] of Object.entries(REFERENCES)) {
    it(`#28.2ab958de the reference ${name} on mains power, Low Power Mode off and thermal state nominal is judged: five runs within 10 ms pass, five well over it fail`, () => {
      const machine = { ...hardware, ...QUALIFYING };
      expect(judged(machine, WITHIN).status).toBe('PASS');
      expect(judged(machine, OVER).status).toBe('FAIL');
    });
  }

  for (const [name, machine] of Object.entries(READINGS)) {
    it(`#28.2ab958de on ${name} the timing is INCONCLUSIVE whether its five runs are within 10 ms or over it`, () => {
      for (const runs of [WITHIN, OVER]) {
        const result = judged(machine, runs);
        expect(result.status, `${name}, runs ${runs.join(', ')} ms: ${result.reason ?? ''}`).toBe('INCONCLUSIVE');
      }
    });
  }

  it('#28.2ab958de on a reference Mac, five runs neither all within 10 ms nor all over it by the margin are INCONCLUSIVE', () => {
    expect(judged(AIR, [3, 4, 5, 11, 4]).status).toBe('INCONCLUSIVE');
    expect(judged(AIR, [10.2, 10.3, 10.1, 10.4, 10.2]).status).toBe('INCONCLUSIVE');
  });

  it('#28.2ab958de the machine this file runs on is judged only if it is a qualifying reference Mac', () => {
    const machine = fingerprint();
    const qualifies = Object.values(REFERENCES).some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)
      && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
    expect(judged(machine, WITHIN).status).toBe(qualifies ? 'PASS' : 'INCONCLUSIVE');
  });
});
