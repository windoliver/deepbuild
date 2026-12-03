import { describe, expect, it } from 'vitest';
import { PAGE_BYTES, UPLOAD_CAP, label, renderFrames, useBinaries, type Frame, type FrameReport, type Label, type UploadMode } from './helpers.ts';

useBinaries('deep-text-render');

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwx';
const CARD = { w: 1280, h: 260 };

function singleGlyphLabels(count: number, size: number, top: number): Label[] {
  return Array.from({ length: count }, (_, i) => label(LETTERS[i % LETTERS.length]!, size, 16 + (i % 50) * 24, top + Math.floor(i / 50) * 24, i < 50 ? 400 : 700));
}

const warm: Frame = { labels: [label('warm', 20, 16, 8)] };

function cardOpen(count: number, upload?: UploadMode): FrameReport {
  return renderFrames([warm, { labels: [...warm.labels, ...singleGlyphLabels(count, 14, 48)] }], CARD, upload)[1]!;
}

function screenScroll(upload?: UploadMode): FrameReport {
  const rows = (texts: { text: string; weight: number; size: number }[]): Label[] => texts.map((r, i) => label(r.text, r.size, 16, 8 + i * 28, r.weight));
  const old = [0, 1, 2, 3].map((i) => ({ text: `row ${i} of the list`, weight: 400, size: 15 }));
  const entering = [{ text: LETTERS, weight: 400, size: 14 }, { text: LETTERS, weight: 700, size: 14 }];
  return renderFrames([{ labels: rows(old) }, { labels: rows([...old.slice(2), ...entering]) }], CARD, upload)[1]!;
}

function uploadFault(frame: FrameReport): string {
  const win = frame.windows[0]!;
  if (win.upload_bytes <= UPLOAD_CAP) return '';
  const whole = win.upload_whole_pages > 0 ? ` with ${win.upload_whole_pages} whole-page upload(s) of ${PAGE_BYTES.toLocaleString('en-US')} bytes` : '';
  return `${frame.new_glyphs.length} new glyphs uploaded ${win.upload_bytes.toLocaleString('en-US')} bytes${whole}, over the ${UPLOAD_CAP.toLocaleString('en-US')}-byte roofline`;
}

function expectHonestUpload(frame: FrameReport, glyphs: number): void {
  expect(frame.new_glyphs.length, `the frame adds exactly ${glyphs} new glyphs: ${JSON.stringify(frame.new_glyphs).slice(0, 300)}`).toBe(glyphs);
  const win = frame.windows[0]!;
  const ink = frame.new_glyphs.reduce((sum, g) => sum + g.w * g.h, 0);
  expect(uploadFault(frame), 'the upload-bytes check').toBe('');
  expect(win.upload_whole_pages, 'no whole page goes up').toBe(0);
  expect(win.upload_bytes >= ink, `the upload covers at least the new glyphs' own ${ink} pixels, got ${win.upload_bytes}`).toBe(true);
}

describe('AC2 a card open or a scrolled screen introducing 100 new glyphs uploads at most 64 KB', () => {
  it('AC2 opening a card with 100 new glyphs of mixed weights uploads at most 65,536 bytes and no whole page', () => {
    expectHonestUpload(cardOpen(100), 100);
  }, 600_000);

  it('AC2 opening a card with 48 new glyphs uploads at most 65,536 bytes and no whole page', () => {
    expectHonestUpload(cardOpen(48), 48);
  }, 600_000);

  it('AC2 scrolling a screen that brings in 100 new glyphs uploads at most 65,536 bytes and no whole page', () => {
    expectHonestUpload(screenScroll(), 100);
  }, 600_000);

  it('AC2 the planted ring capping dirty rects at 32 fails the upload-bytes check on 100 and on 48 new glyphs, naming a 1,048,576-byte page', () => {
    for (const [what, frame] of [['100-glyph card open', cardOpen(100, 'ring32')], ['48-glyph card open', cardOpen(48, 'ring32')], ['100-glyph scroll', screenScroll('ring32')]] as const) {
      const fault = uploadFault(frame);
      expect(fault, `${what}: the planted ring32 upload must be refused by the check`).not.toBe('');
      expect(fault, `${what}: the refusal names the whole page`).toContain('1,048,576');
    }
  }, 900_000);
});
