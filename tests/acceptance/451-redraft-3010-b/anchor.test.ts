import { describe, expect, it } from 'vitest';
import { valueAt } from '../265/helpers.ts';
import {
  BLENDED_Z, CRITERION, DUST, FPS, FRAMES, HELD_X, TIMEOUT, WALKER_Y, arr, birthsOf, bucketOf, draggedKnob, frameTime, isObject,
  logicWalker, num, obj, rowsHash, runNoop, show, stillWalker, useDeepGpu, useTempDir, view3d, FLICKS,
  type JsonObject, type V3,
} from './helpers.ts';

const gpu = useDeepGpu();
const tmp = useTempDir();
const FIRST_JUDGED = FPS + 1;

const v3 = (v: unknown, what: string): V3 => {
  expect(Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what} is [x, y, z], got ${show(v)}`).toBe(true);
  return v as V3;
};
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9;

describe(`${CRITERION} a world-space emitter on a logic-moved anchor is checked and read from the bake; one on a dragged anchor is refused`, () => {
  it(`${CRITERION} a world-space emitter whose anchor a logic array moves is checked, and every particle stands where drawing placed that anchor at its birth bucket, the logic bake's value then`, () => {
    const dir = tmp();
    const logic = logicWalker(dir);
    const [still, played] = runNoop(gpu(), dir, [
      { call: 'particles', doc: stillWalker(dir), t: [0], items: ['dust'] },
      view3d({ doc: logic.doc, assets: logic.assets, fps: FPS, from: 0, frames: FRAMES, particles: ['dust'], particle_cull: 'none', evaluate: ['items/walker/at/pos'] }),
    ]);
    expect(played!['code'], `the world-space emitter dust, whose anchor walker the logic item stride moves, is checked and drawn, not refused: ${show(played)}`).toBeUndefined();
    const births = birthsOf(still!, 'dust', 'dust on a walker nothing moves');
    const frames = arr(played!['frames'], 'the logic walker: frames').map((f, i) => obj(f, `the logic walker: frames[${i}]`));
    expect(frames.map((f) => f['frame']), `the logic walker draws frames 0 to ${FRAMES - 1}`).toEqual(Array.from({ length: FRAMES }, (_, n) => n));
    const drawn = frames.map((f) => v3(obj(f['values'], `frame ${String(f['frame'])}: values`)['items/walker/at/pos'], `frame ${String(f['frame'])}: items/walker/at/pos`));
    const offBake: string[] = [];
    for (let n = 1; n < FRAMES; n++) {
      const want: V3 = [valueAt(HELD_X, 2 * n), WALKER_Y, valueAt(BLENDED_Z, 2 * n - 1)];
      if (!drawn[n]!.every((x, k) => near(x, want[k]!))) offBake.push(`frame ${n}: walker drawn at ${show(drawn[n])}, the bake gives ${show(want)}`);
    }
    expect(offBake, 'drawing places walker where the logic bake puts it: x held from step 2n, z blended one step late').toEqual([]);
    const misplaced: string[] = [];
    for (let n = FIRST_JUDGED; n < FRAMES; n++) {
      const t = frameTime(n) / FLICKS;
      const rows = Array.from({ length: DUST.count }, (_, row) => {
        const p = births.find((b) => b.row === row && b.born <= t && t < b.ends);
        return p ? drawn[bucketOf(p.born)]! : null;
      });
      const live = rows.filter((r) => r !== null).length;
      expect(live, `frame ${n}: dust keeps about ${DUST.rate * DUST.life} particles alive`).toBeGreaterThanOrEqual(30);
      const got = obj(obj(frames[n]!['particles'], `frame ${n}: particles`)['dust'], `frame ${n}: particles.dust`);
      expect(num(got['live'], `frame ${n}: particles.dust.live`), `frame ${n}: dust's live particles`).toBe(live);
      const want = rowsHash(rows);
      if (got['hash'] !== want) misplaced.push(`frame ${n} (${t.toFixed(4)} s): dust's particles hash to ${String(got['hash']).slice(0, 12)}, not ${want.slice(0, 12)}, where drawing placed its anchor walker at each particle's birth bucket`);
    }
    expect(misplaced, `the world-space emitter dust reads its anchor walker from the logic bake at each birth bucket, as drawing reads it: ${misplaced.length} of ${FRAMES - FIRST_JUDGED} frames differ`).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERION} a world-space emitter whose anchor a live drag moves is refused at check, naming the anchor`, () => {
    const dir = tmp();
    const [reply] = runNoop(gpu(), dir, [view3d({ doc: draggedKnob(dir), fps: FPS, from: 0, frames: 1, particles: ['glow'], particle_cull: 'none' })]);
    expect(reply!['code'], `the world-space emitter glow, whose anchor knob the control slide drags live, is refused at check: ${show(reply)}`).toBe('refused');
    const errors = (Array.isArray(reply!['issues']) ? reply!['issues'] : []).filter((i): i is JsonObject => isObject(i) && i['severity'] === 'error');
    const naming = errors.filter((i) => Array.isArray(i['ids']) && i['ids'].includes('knob'));
    expect(naming.length, `an error issue names the dragged anchor knob among its ids: ${show(errors)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
