import { describe, expect, it } from 'vitest';
import { checkCall, checked, errorsWith, f, pass, requireGpu, run, shown, useBin, useOut, type JsonObject } from './helpers.ts';

const ID = '#4009.f7d1594c';
const bin = useBin();
const out = useOut();

const stops = (n: number): JsonObject[] => Array.from({ length: n }, (_, i) => ({ at: i / (n - 1), color: [i / (n - 1), 0.5, 1 - i / (n - 1), 1] }));
const fbm = (octaves: number): JsonObject => pass(`fbm_${octaves}`, { v: f('fbm_3d@1', { p: 'p', seed: 7, octaves }), out: f('compose@1', { x: 'v', y: 'v', z: 'v', w: 1 }) });
const ramp = (n: number): JsonObject => pass(`ramp_${n}`, {
  v: f('color_ramp@1', { x: 'c6', stops: stops(n), space: 'oklab' }), vx: f('split@1', { x: 'v', pick: 'x' }),
  out: f('compose@1', { x: 'vx', y: 'vx', z: 'vx', w: 1 }),
});

describe(`${ID} fbm_3d past 8 octaves and color_ramp past 16 stops are refused at check`, () => {
  it(`${ID} fbm_3d with 12 octaves is refused with op.octaves_cap and color_ramp with 20 stops with op.ramp_stops_cap, before any pipeline, while 8 octaves and 16 stops check`, () => {
    requireGpu();
    const [f8, f12, r16, r20] = run(bin(), out(), [fbm(8), fbm(12), ramp(16), ramp(20)].map((op) => checkCall(op))).map((r, i) => checked(r, ['fbm 8', 'fbm 12', 'ramp 16', 'ramp 20'][i]!));
    expect(f8!.outcome, `fbm_3d with 8 octaves checks: ${shown(f8!.raw)}`).toBe('accepted');
    expect(r16!.outcome, `color_ramp with 16 stops checks: ${shown(r16!.raw)}`).toBe('accepted');
    for (const [c, code] of [[f12!, 'op.octaves_cap'], [r20!, 'op.ramp_stops_cap']] as const) {
      expect(c.outcome, shown(c.raw)).toBe('refused');
      expect(errorsWith(c, [code]).length, `refused with ${code}: ${shown(c.raw['issues'])}`).toBeGreaterThan(0);
      expect(c.pipeline, `no pipeline was made for a graph refused with ${code}`).toBe(false);
    }
  }, 3_600_000);
});
