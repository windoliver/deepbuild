import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AC, askMeasured, DECODED_CAP, fixture, fixtureJson, refusalOf } from './helpers.ts';

const NAME = 'dwaa-crafted.exr';

function refusedBeforeAllocating(planted?: string): void {
  const m = askMeasured({ op: 'probe', path: fixture(NAME) }, planted);
  expect(m.signal, `${NAME}: the decode worker was killed (${m.signal}) reading it`).toBeNull();
  expect(m.status, `${NAME}: the decode worker exits 0`).toBe(0);
  const refused = refusalOf(m.reply);
  expect(refused, `${NAME} is refused: ${JSON.stringify(m.reply).slice(0, 600)}`).not.toBeNull();
  expect(JSON.stringify(refused), `${NAME}: the refusal names the chunk`).toMatch(/chunk/i);
  expect(m.peakBytes, `${NAME}: the decode worker's peak memory ${(m.peakBytes / 2 ** 20).toFixed(1)} MiB stays under 64 MB`).toBeLessThan(DECODED_CAP);
}

describe(`${AC[10]} a crafted DWAA chunk claiming more AC coefficients than its channels hold is refused before any section buffer is allocated`, () => {
  it(`${AC[10]} the crafted DWAA file is refused naming the chunk, with the worker's peak memory under 64 MB`, () => {
    const crafted = fixtureJson('dwaa-crafted.json');
    expect(statSync(fixture(NAME)).size, `${NAME} is a small file`).toBeLessThan(2048);
    expect(crafted['claimed_ac_count'] as number, `${NAME} claims more AC coefficients than its channels hold`).toBeGreaterThan(crafted['capacity'] as number);
    refusedBeforeAllocating();
  });

  it(`${AC[10]} planted dwaa_sizes_from_count exceeds 64 MB or is killed by the cap, and fails, naming the file`, () => {
    expect(() => refusedBeforeAllocating('dwaa_sizes_from_count')).toThrow(/dwaa-crafted\.exr/);
  });
});
