import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LIGHTING, SECOND_CASCADE, TONE_MAP, arr, blessCall, castleView, decided, goldenCall, keptTrail, obj, run, shown, skipOffMetal, str,
  useDir, useGpu, type JsonObject, type Planted,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

interface Compared { verdict: string; reason: string; firstDiffers: string; following: string[]; rows: { pass: string; equal: boolean }[]; kept: string[] }

function goldenUnder(planted: Planted): Compared {
  const out = dir();
  const store = join(out, 'store');
  const view = castleView();
  const [bless] = run(bin(), out, [blessCall(store, view)]);
  decided(bless!, 'the castle blessed by the shipped program');
  const kept = keptTrail(store, 'the castle blessed by the shipped program').rows.map((r) => r.pass);
  const [reply] = run(bin(), out, [goldenCall(store, view)], planted);
  const what = `the castle's golden under --planted ${planted}`;
  const g = reply as JsonObject;
  console.log(`${AC[12]}: ${what}: ${shown(g)}`);
  const trail = obj(g['trail'], `${what}: trail`);
  return {
    verdict: str(g['verdict'], `${what}: verdict`),
    reason: str(g['reason'], `${what}: reason`),
    firstDiffers: str(trail['first_differs'], `${what}: trail.first_differs`),
    following: arr(trail['following'], `${what}: trail.following`).map((p, i) => str(p, `${what}: trail.following[${i}]`)),
    rows: arr(trail['rows'], `${what}: trail.rows`).map((r, i) => {
      const o = obj(r, `${what}: trail.rows[${i}]`);
      expect(typeof o['equal'], `${what}: trail.rows[${i}].equal is true or false`).toBe('boolean');
      return { pass: str(o['pass'], `${what}: trail.rows[${i}].pass`), equal: o['equal'] as boolean };
    }),
    kept,
  };
}

function expectFirstDiffers(c: Compared, pass: string, what: string): void {
  expect(c.verdict, `${what}: the golden comparison fails`).toBe('FAIL');
  expect(c.rows.map((r) => r.pass), `${what}: the trail compares row by row with the kept one`).toEqual(c.kept);
  expect(c.firstDiffers, `${what}: names the first pass whose hashes differ`).toBe(pass);
  expect(c.reason.startsWith(`first_differs: ${pass}`), `${what}: the reason starts "first_differs: ${pass}", ahead of any perceptual number; it reads "${c.reason}"`).toBe(true);
  const at = c.rows.findIndex((r) => r.pass === pass);
  expect(at, `${what}: ${pass} has a row`).toBeGreaterThanOrEqual(0);
  expect(c.rows.slice(0, at).filter((r) => !r.equal).map((r) => r.pass), `${what}: every row before ${pass} is equal`).toEqual([]);
  expect(c.rows[at]!.equal, `${what}: ${pass}'s row differs`).toBe(false);
  expect(c.following, `${what}: following lists every later pass whose hashes also differ, in order`).toEqual(c.rows.slice(at + 1).filter((r) => !r.equal).map((r) => r.pass));
}

describe(`${AC[12]} a failing castle golden names the first pass that differs`, () => {
  it(`${AC[12]} planted shadow_bias_doubled_cascade_2: the golden comparison names the second cascade's shadow pass as the first that differs and lists the lighting pass and the passes after it as following`, (ctx) => {
    skipOffMetal(ctx.skip);
    const c = goldenUnder('shadow_bias_doubled_cascade_2');
    const what = '--planted shadow_bias_doubled_cascade_2';
    expectFirstDiffers(c, SECOND_CASCADE, what);
    expect(c.following[0], `${what}: the lighting pass is the first following`).toBe(LIGHTING);
    const lit = c.rows.findIndex((r) => r.pass === LIGHTING);
    expect(c.following, `${what}: the lighting pass and every pass after it follow`).toEqual(c.rows.slice(lit).map((r) => r.pass));
    expect(c.following, `${what}: the tone map follows`).toContain(TONE_MAP);
  }, 3_600_000);

  it(`${AC[12]} planted tone_map_changed: the golden comparison names the tone map as the first that differs and every earlier row is equal`, (ctx) => {
    skipOffMetal(ctx.skip);
    expectFirstDiffers(goldenUnder('tone_map_changed'), TONE_MAP, '--planted tone_map_changed');
  }, 3_600_000);
});
