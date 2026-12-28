import { describe, expect, it } from 'vitest';
import { RENDER_BIN, isObject, one, requireMacos, useBinaries, type JsonObject, type JsonValue } from './helpers.ts';

useBinaries('deep-text-render');

const PAGE_BYTES = 1_048_576;
const CARD: Rgb = [24, 24, 24];
const WHITE: Rgb = [255, 255, 255];
const WINDOWS = 2;

type Rgb = [number, number, number];
type Mode = 'rect' | 'whole_page';
interface Label { text: string; x: number; y: number; size: number; weight: number; font: string; color: Rgb }
interface Frame { labels: Label[] }
interface Glyph { w: number; h: number }
interface WindowReport { upload_bytes: number; upload_rects: { page: number; x: number; y: number; w: number; h: number }[]; upload_whole_pages: number; pages: number[] }
interface FrameReport { new_glyphs: Glyph[]; windows: WindowReport[] }

const label = (text: string, size = 26, x = 16, y = 16): Label => ({ text, x, y, size, weight: 400, font: 'body', color: WHITE });

function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value, `SURFACE MISSING: ${what} must be a number, got ${JSON.stringify(value)}`).toBe('number');
  return value as number;
}

function render(frames: Frame[], windows: number, upload: Mode, card: { w: number; h: number }): FrameReport[] {
  requireMacos();
  const request: JsonObject = { card: { ...card, color: CARD }, windows, frames: frames as unknown as JsonValue, upload };
  const report = one(RENDER_BIN, ['render'], request);
  if (report['ok'] !== true && report['code'] === 'unsupported_platform') expect.fail('INCONCLUSIVE: the render reports unsupported_platform; this is not a pass');
  expect(report['ok'], `render refused the request (a missing \`frames\`/\`windows\`/\`upload\` surface answers bad_input): ${JSON.stringify(report)}`).toBe(true);
  const list = report['frames'];
  expect(Array.isArray(list) && list.length === frames.length, `SURFACE MISSING: report.frames has one entry per frame: ${JSON.stringify(report).slice(0, 400)}`).toBe(true);
  return (list as JsonValue[]).map((entry, i) => {
    expect(isObject(entry), `report.frames[${i}] is an object`).toBe(true);
    const f = entry as JsonObject;
    const glyphs = f['new_glyphs'];
    expect(Array.isArray(glyphs), `SURFACE MISSING: frames[${i}].new_glyphs`).toBe(true);
    const wins = f['windows'];
    expect(Array.isArray(wins) && wins.length === windows, `SURFACE MISSING: frames[${i}].windows has one entry per window`).toBe(true);
    return {
      new_glyphs: (glyphs as JsonValue[]).map((g) => ({ w: num((g as JsonObject)['w'], 'new_glyphs[].w'), h: num((g as JsonObject)['h'], 'new_glyphs[].h') })),
      windows: (wins as JsonValue[]).map((w, k) => {
        const o = w as JsonObject;
        const rects = o['upload_rects'];
        expect(Array.isArray(rects), `SURFACE MISSING: frames[${i}].windows[${k}].upload_rects`).toBe(true);
        const pages = o['pages'];
        expect(Array.isArray(pages), `SURFACE MISSING: frames[${i}].windows[${k}].pages`).toBe(true);
        return {
          upload_bytes: num(o['upload_bytes'], `frames[${i}].windows[${k}].upload_bytes`),
          upload_rects: rects as WindowReport['upload_rects'],
          upload_whole_pages: num(o['upload_whole_pages'], `frames[${i}].windows[${k}].upload_whole_pages`),
          pages: pages as number[],
        };
      }),
    };
  });
}

function burstFault(win: WindowReport, glyphs: Glyph[]): string {
  const ink = glyphs.reduce((sum, g) => sum + g.w * g.h, 0);
  const faults: string[] = [];
  if (win.upload_whole_pages !== 0 || win.upload_bytes >= PAGE_BYTES) {
    faults.push(`${glyphs.length} new glyphs on a warm page took ${win.upload_whole_pages} whole-page upload(s) and ${win.upload_bytes.toLocaleString('en-US')} bytes; only the touched bytes may go up, less than a whole page of ${PAGE_BYTES.toLocaleString('en-US')} bytes`);
  }
  if (win.upload_rects.length === 0) faults.push(`${glyphs.length} new glyphs uploaded no rect`);
  if (win.upload_bytes < ink) faults.push(`${win.upload_bytes.toLocaleString('en-US')} bytes uploaded, fewer than the ${ink.toLocaleString('en-US')} bytes the new glyphs' own bitmaps hold`);
  return faults.join('; ');
}

function many(sizes: number[]): Label[] {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const out: Label[] = [];
  for (const size of sizes) for (const phase of [0, 0.25, 0.5, 0.75]) {
    const i = out.length;
    out.push(label(letters, size, 8 + (i % 3) * 560 + phase, 8 + Math.floor(i / 3) * 52));
  }
  return out;
}
const MANY_CARD = { w: 1700, h: 760 };

const warm: Frame = { labels: [label('abc')] };
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
const bursts: { name: string; labels: Label[]; card: { w: number; h: number }; count: (n: number) => boolean; expected: string }[] = [
  { name: '32', labels: [label(UPPER, 26, 8, 8)], card: { w: 900, h: 120 }, count: (n) => n === 32, expected: 'exactly 32' },
  { name: '33', labels: [label(`${UPPER}6`, 26, 8, 8)], card: { w: 900, h: 120 }, count: (n) => n === 33, expected: 'exactly 33' },
  { name: '48', labels: [label(`${UPPER}6789defghijklmno`, 26, 8, 8)], card: { w: 1300, h: 120 }, count: (n) => n === 48, expected: 'exactly 48' },
  { name: '500', labels: many([14, 15, 16, 17, 18]), card: { w: 1700, h: 400 }, count: (n) => n >= 500, expected: 'at least 500' },
];

describe('AC2 over 1,000 new glyphs on one page in a frame, total bytes never exceed one page (redraft 4428)', () => {
  it('AC2 1,000+ new glyphs in one frame upload at most one page in each of two windows', () => {
    const frames = render([warm, { labels: many([14, 15, 16, 17, 18, 19, 20, 21, 22, 23]) }], WINDOWS, 'rect', MANY_CARD);
    const burst = frames[1]!;
    expect(burst.new_glyphs.length >= 1000, `the frame adds at least 1,000 new glyphs, added ${burst.new_glyphs.length}`).toBe(true);
    burst.windows.forEach((win, k) => {
      expect(win.pages.length, `window ${k}: the glyphs sit on one atlas page: ${JSON.stringify(win.pages)}`).toBe(1);
      expect(win.upload_bytes <= PAGE_BYTES, `window ${k}: ${win.upload_bytes} bytes uploaded, more than one page (${PAGE_BYTES})`).toBe(true);
      expect(win.upload_bytes > 0, `window ${k} uploaded the glyphs`).toBe(true);
    });
  }, 300_000);

  it('AC2 past 32 rects no whole page: 32, 33, 48 and 500 new glyphs on a warm page each upload rects of less than one page in each of two windows', () => {
    const faults: string[] = [];
    for (const burst of bursts) {
      const frame = render([warm, { labels: burst.labels }], WINDOWS, 'rect', burst.card)[1]!;
      expect(burst.count(frame.new_glyphs.length), `the ${burst.name}-glyph frame adds ${burst.expected} new glyphs, added ${frame.new_glyphs.length}`).toBe(true);
      frame.windows.forEach((win, k) => {
        expect(win.pages.length, `${burst.name} glyphs, window ${k}: the glyphs sit on one atlas page: ${JSON.stringify(win.pages)}`).toBe(1);
        const fault = burstFault(win, frame.new_glyphs);
        if (fault !== '') faults.push(`${burst.name} glyphs, window ${k}: ${fault}`);
      });
    }
    expect(faults, faults.join('\n')).toEqual([]);
  }, 600_000);

  it('AC2 the planted whole-page twin fails the same check at 33 new glyphs, naming 1,048,576 bytes', () => {
    const frame = render([warm, { labels: bursts[1]!.labels }], WINDOWS, 'whole_page', bursts[1]!.card)[1]!;
    expect(frame.new_glyphs.length, 'the planted twin adds 33 new glyphs too').toBe(33);
    frame.windows.forEach((win, k) => {
      const fault = burstFault(win, frame.new_glyphs);
      expect(fault, `window ${k}: the planted whole-page twin must be refused by the check`).not.toBe('');
      expect(fault, `window ${k}: the refusal names a whole page`).toContain('1,048,576');
    });
  }, 300_000);
});
