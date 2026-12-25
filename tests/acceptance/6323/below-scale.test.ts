import { describe, expect, it } from 'vitest';
import {
  LOOK, MIB, W, liveCall, liveReply, one, requireMetal, sceneDoc, useBuilds, useOut, viewOf, writeDoc, type JsonObject, type Rung,
} from '../379/helpers.ts';

const builds = useBuilds(['default']);
const out = useOut();

const ID = '#6323.1b97ad3e';
const SESSION = 's-show';
const METAL_PAGE_BYTES = 16_384;
const PIPELINE_PACKING_BETWEEN_TWO_STARTS = (46 + 164) * METAL_PAGE_BYTES;
const OPENED_FRAMES = 12;
const HOLD_FRAMES = 20;
const LARGER: [number, number] = [3456, 2234];
const SMALLER: [number, number] = [2560, 1664];
const IN_PLAY: [number, number] = [1280, 720];
const HOLDS: Rung[] = [
  'base', 'scale_1_moving', 'base', 'scale_1_moving', 'base',
  'samples_4_moving', 'full_res_effects', 'shadows_2x',
  'effects_off', 'lod_down', 'internal_scale_down', '30hz', 'freeze', 'placeholder',
];
const FIRST_HOLD_WITH_BOTH_SCALES_MADE = 2;

interface Reading { frame: number; scale: number; historyFrames: number; count: number; growth: number }

const bytes = (n: number): string => `${n.toLocaleString('en-US')} B`;
const sizeOf = ([w, h]: [number, number]): string => `${w} × ${h}`;

function showpiece(size: [number, number]): JsonObject {
  return {
    ...sceneDoc({ title: 'Showpiece', class: 'showpiece', size, boxes: 20 }),
    channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '60s', value: 1800, interp: 'linear' } } } },
  };
}

function readingsOfHolds(size: [number, number], holds: Rung[], holdFrames: number): Reading[][] {
  const doc = writeDoc(out(), `showpiece-${size[0]}`, showpiece(size));
  const call = liveCall({
    frames: holds.length * holdFrames,
    sessions: [{ session: SESSION, writer: W.alpha, doc, size }],
    events: holds.slice(1).map((to, i) => ({ frame: (i + 1) * holdFrames + 1, rung: { session: SESSION, to } })),
    report: ['memory'],
  });
  const live = liveReply(one(builds.bin(), out(), { ...call, look: { ...LOOK, history: { mode: 'antialias', window: 8 } } }), `the showpiece at ${sizeOf(size)}`);
  const readings = live.frames.map((f): Reading => {
    const view = viewOf(f, SESSION);
    const held = f.writers!.find((w) => w.writer === W.alpha)!;
    return { frame: f.frame, scale: view.internal_scale, historyFrames: view.history_frames, count: held.count_bytes, growth: f.device_bytes! - live.device_before! };
  });
  return holds.map((_, i) => readings.slice(i * holdFrames, (i + 1) * holdFrames));
}

function countsPastTheDevice(when: string, readings: Reading[]): string[] {
  const past = readings.filter((r) => r.count > r.growth);
  if (past.length === 0) return [];
  const worst = past.reduce((a, b) => (b.count - b.growth > a.count - a.growth ? b : a));
  return [`${when}: the count passes the device's growth in ${past.length} of ${readings.length} frames, at most by ${bytes(worst.count - worst.growth)} at frame ${worst.frame} (${bytes(worst.count)} counted, ${bytes(worst.growth)} grown)`];
}

function twoSlotsAndTheHistoryColor([w, h]: [number, number], r: Reading): number {
  return 2 * w * h * 4 + r.historyFrames * Math.round(w * r.scale) * Math.round(h * r.scale) * 8;
}

const shown = (r: Reading): string => `frame ${r.frame} at scale ${r.scale} with ${r.historyFrames} history frames: ${bytes(r.count)} counted, ${bytes(r.growth)} grown`;

describe(`${ID} a view drawn below full scale counts what it holds at that scale`, () => {
  it(`${ID} the showpiece opened below full scale at ${sizeOf(LARGER)} and at ${sizeOf(SMALLER)} never counts more than the device's allocated size grew by, and its count differs between the two sizes by what the device's growth does`, () => {
    requireMetal();
    const [larger, smaller] = [LARGER, SMALLER].map((size) => readingsOfHolds(size, ['base'], OPENED_FRAMES)[0]!) as [Reading[], Reading[]];
    const [largerLast, smallerLast] = [larger.at(-1)!, smaller.at(-1)!];
    console.log(`${sizeOf(LARGER)}: ${shown(largerLast)}; ${sizeOf(SMALLER)}: ${shown(smallerLast)}`);
    for (const r of [...larger, ...smaller]) expect(r.scale, `frame ${r.frame} draws below full scale`).toBeLessThan(1);
    const past = [...countsPastTheDevice(sizeOf(LARGER), larger), ...countsPastTheDevice(sizeOf(SMALLER), smaller)];
    const counted = largerLast.count - smallerLast.count;
    const grown = largerLast.growth - smallerLast.growth;
    expect.soft(past, past.join('; ')).toEqual([]);
    expect(Math.abs(counted - grown), `the larger view counts ${bytes(counted)} more and the device grew by ${bytes(grown)} more for it, within 1 MiB and what pipelines pack differently between two starts`)
      .toBeLessThanOrEqual(MIB + PIPELINE_PACKING_BETWEEN_TWO_STARTS);
  }, 1_800_000);

  it(`${ID} when a rung raises the showpiece from half to full scale in play and another lowers it back, the count moves by what the device's allocated size moves by, within 1 MiB, read from the second time each scale is drawn, since the first time made its pipelines; and at every rung of the ladder the count never passes the device's growth`, () => {
    requireMetal();
    const holds = readingsOfHolds(IN_PLAY, HOLDS, HOLD_FRAMES);
    const [below, full, belowAgain] = holds.slice(FIRST_HOLD_WITH_BOTH_SCALES_MADE).map((hold) => hold.at(-1)!) as [Reading, Reading, Reading];
    console.log(holds.map((hold, i) => `${HOLDS[i]}: ${shown(hold.at(-1)!)}`).join('\n'));
    expect(full.scale, 'scale_1_moving draws at full scale').toBe(1);
    for (const r of [below, belowAgain]) expect(r.scale, `the base rung draws below full scale at frame ${r.frame}`).toBeLessThan(1);
    const past = holds.flatMap((hold, i) => countsPastTheDevice(`hold ${i + 1}, ${HOLDS[i]}`, hold));
    expect.soft(past, past.join('; ')).toEqual([]);
    for (const r of [below, full, belowAgain]) {
      expect.soft(r.count, `${shown(r)}; it holds at least two slots of 4 bytes a pixel and its history's half-float color`).toBeGreaterThanOrEqual(twoSlotsAndTheHistoryColor(IN_PLAY, r));
    }
    for (const [way, from, to] of [['up', below, full], ['back down', full, belowAgain]] as const) {
      const counted = to.count - from.count;
      const moved = to.growth - from.growth;
      expect.soft(Math.abs(counted - moved), `the scale goes ${way}: the count moves by ${bytes(counted)} and the device's allocated size by ${bytes(moved)}`).toBeLessThanOrEqual(MIB);
    }
  }, 1_800_000);
});
