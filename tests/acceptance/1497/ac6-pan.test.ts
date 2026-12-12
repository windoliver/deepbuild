import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOOK, TIMEOUT, accepted, arr, bottomBarProblems, decodePng, ink, needsMac, num, obj, page, run, scratch, shapedGlyphs, str, useBin, type Image, type JsonObject,
} from './helpers.ts';

const AC6 = '#1497.ab297371 (AC6)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac6');
const DOC = page('pan-1497', [200, 120], [{ id: 'label', text: 'EEEE', pos: [8.37, 30.1] }]);
const STEP = 0.25;
const MOVES = 16;
const END: [number, number] = [0, STEP * MOVES];

interface Pan { moving: { y: number; image: Image }[]; settled: Image }

function pan(tag: string, extra: JsonObject): Pan {
  needsMac();
  const shots = join(dir, `${tag}-moving`);
  const settle = join(dir, `${tag}-settled.png`);
  const moves = Array.from({ length: MOVES }, (_, k) => ({ at: [0, STEP * (k + 1)], t: 0 }));
  const [answer] = run(bin(), ['live'], [{
    doc: DOC, look: LOOK, view: { zoom: 1, theme: 'light', rect: [0, 0, 100, 60] }, moves,
    captures: [{ phase: 'move', dir: shots }, { phase: 'settle', frame: 'last', out: settle }], ...extra,
  }]);
  const frames = arr(accepted(answer!, 'live')['frames'], 'live frames').map((f, k) => obj(f, `live frame ${k}`));
  const moving = frames.filter((f) => str(f['phase'], 'phase') === 'move').map((f) => {
    const file = join(shots, `${num(f['frame'], 'frame')}.png`);
    expect(existsSync(file), `the live run wrote its move frame ${String(f['frame'])}`).toBe(true);
    return { y: num(arr(f['rect'], 'rect')[1], 'rect y'), image: decodePng(readFileSync(file)) };
  });
  expect(moving.length, 'one move frame a move').toBe(MOVES);
  expect(existsSync(settle), 'the live run wrote its last settle frame').toBe(true);
  return { moving, settled: decodePng(readFileSync(settle)) };
}

function offsetProblems(p: Pan): string[] {
  const at = p.moving.map((m) => ink(m.image).cy + m.y);
  return at.flatMap((o, k) => (Math.abs(o - at[0]!) <= 1 / 8 ? [] : [
    `move frame ${k + 1} (the view ${p.moving[k]!.y} u down): the label sits ${(o - at[0]!).toFixed(3)} px off its offset from the view in the first move frame, past 1/8 px`,
  ]));
}

let right: Pan | undefined;
const panned = (): Pan => (right ??= pan('right', {}));

describe(`${AC6} text in a panning view keeps its vertical phases and lands on a row when the view settles`, () => {
  it(`${AC6} while the view pans down 0.25 u a frame, the 13 u label keeps its offset from the view within 1/8 px in every live frame at scale 1`, () => {
    expect(offsetProblems(panned())).toEqual([]);
  }, TIMEOUT);

  it(`${AC6} when the pan ends, the label's baseline is on a whole row: each E's bottom bar is one pixel row, the row on the baseline, at 90% of peak coverage or more`, () => {
    const glyphs = shapedGlyphs(bin(), dir, DOC, 'label', 1);
    expect(bottomBarProblems(panned().settled, glyphs, 1, 'the settled live frame', END)).toEqual([]);
  }, TIMEOUT);

  it(`${AC6} the planted always_snap, which rounds every text's baseline to a whole device pixel, fails the pan, the label leaving its offset by more than 1/8 px`, () => {
    expect(offsetProblems(pan('planted', { planted: 'always_snap' })).length, 'the planted always-snap passes the pan').toBeGreaterThan(0);
  }, TIMEOUT);
});
