import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, cargo, requireMetal } from './helpers.ts';

const ARGS = ['test', '--locked', '-p', 'deep-gpu-layer', 'heightmap'];

function results(stdout: string): { passed: number; failed: number; names: string[] } {
  const sums = [...stdout.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed/g)];
  const names = [...stdout.matchAll(/^test (\S+) \.\.\. (\w+)/gm)].map(([, name, verdict]) => `${name} ${verdict}`);
  return { passed: sums.reduce((n, m) => n + Number(m[1]), 0), failed: sums.reduce((n, m) => n + Number(m[2]), 0), names };
}

describe('the GPU layer’s own tests draw a heightmap plate through the call’s assets', () => {
  it(`${AC.ownTest} deep-gpu-layer has a test named for the heightmap plate, and cargo test runs it and it passes`, () => {
    requireMetal();
    const r = cargo(ARGS);
    expect(r.error?.message ?? '', 'cargo runs').toBe('');
    const { passed, failed, names } = results(r.stdout);
    expect(`${passed} passed, ${failed} failed, exit ${String(r.status)}: ${names.join(', ')}`, `cargo ${ARGS.join(' ')} runs a heightmap test of deep-gpu-layer and every one passes; stderr: ${r.stderr.slice(-3000)}`)
      .toMatch(/^[1-9]\d* passed, 0 failed, exit 0: /);
  }, 2 * TIMEOUT);
});
