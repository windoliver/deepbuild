import { describe, expect, it } from 'vitest';
import { CANVAS_RENDER, PAGE_BYTES, arr, label, linesOf, num, obj, renderFrames, requireMacos, useBinaries, type Frame, type FrameReport, type JsonObject, type Label } from './helpers.ts';

useBinaries('deep-text-render', 'deep-canvas-render');

const FRAMES = 1000;
const VISIBLE_ROWS = 8;
const ROW_PX = 52;
const ROW_TEXT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwx';
const rowSize = (row: number): number => 14 + ((row * 7.37) % 30);
const topRowAt = (frame: number): number => {
  const within = frame % 200;
  return Math.floor(frame / 200) * 160 + (within < 180 ? within : 360 - within);
};

function scrollFrames(frames: number): { frames: Frame[]; entering: number[] } {
  const out: Frame[] = [];
  const entering: number[] = [];
  let previous = new Set<number>();
  for (let f = 0; f < frames; f++) {
    const top = topRowAt(f);
    const rows = Array.from({ length: VISIBLE_ROWS }, (_, k) => top + k);
    const labels: Label[] = rows.map((row) => label(ROW_TEXT, rowSize(row), 8, 8 + (row - top) * ROW_PX));
    out.push({ labels });
    entering.push(rows.filter((r) => !previous.has(r)).length);
    previous = new Set(rows);
  }
  return { frames: out, entering };
}

function thrashFaults(newGlyphs: number[], entering: number[]): string[] {
  const faults: string[] = [];
  for (let f = 1; f < newGlyphs.length; f++) {
    const allowed = entering[f]! * ROW_TEXT.length;
    if (newGlyphs[f]! > allowed) faults.push(`frame ${f}: ${newGlyphs[f]} glyphs rasterized where only ${entering[f]} entering row(s) of ${ROW_TEXT.length} glyphs may be new, so ${newGlyphs[f]! - allowed} still-visible glyphs were evicted and rasterized again`);
  }
  return faults;
}

const footprint = (reports: FrameReport[]): number => reports.reduce((sum, r) => sum + r.new_glyphs.reduce((s, g) => s + (g.w + 2) * (g.h + 2), 0), 0);

describe('AC4 continuous varied-size scrolling over 1,000 frames evicts no visible glyph', () => {
  it('AC4 every one of 1,000 scrolled frames rasterizes only the glyphs of the rows it brings in, so 0 visible glyphs are evicted or re-rasterized', () => {
    const { frames, entering } = scrollFrames(FRAMES);
    const reports = renderFrames(frames, { w: 1500, h: VISIBLE_ROWS * ROW_PX + 16 });
    const bytes = footprint(reports);
    expect(bytes > 8 * PAGE_BYTES, `the run rasterizes more glyph pixels than 8 pages hold, so the atlas must evict: ${bytes} bytes`).toBe(true);
    const faults = thrashFaults(reports.map((r) => r.new_glyphs.length), entering);
    expect(faults.length, `frames that evicted visible glyphs: ${faults.length} of ${FRAMES - 1}; first: ${JSON.stringify(faults.slice(0, 3))}`).toBe(0);
  }, 1_800_000);

  it('AC4 the thrash check refuses a program that re-rasterizes one visible row in one frame of the scroll', () => {
    const { entering } = scrollFrames(FRAMES);
    const honest = entering.map((e) => e * ROW_TEXT.length);
    const wrong = honest.map((n, f) => (f === 500 ? n + ROW_TEXT.length : n));
    expect(thrashFaults(honest, entering), 'the honest counts pass').toEqual([]);
    expect(thrashFaults(wrong, entering).length, 'one re-rasterized visible row is refused').toBe(1);
  });
});

const ZOOM_STEPS = 60;
const EM = 16;
const START_PX = 12;
const END_PX = 256;
const zoomOf = (k: number): number => (START_PX / EM) * (END_PX / START_PX) ** (k / (ZOOM_STEPS - 1));
const LOOK: JsonObject = { light: { ground: [0, 0, 0], ink: [255, 255, 255] } };
const textDoc = (text: string): JsonObject => ({
  format: 1, id: 'zoom-4428', profile: 'figure', title: 'Zooming text', description: 'One text item zoomed from 12 px to 256 px a em.', size: [96, 28],
  layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
  items: { label: { id: 'label', kind: 'text@1', layer: 'main', name: 'label', order: 'a0', params: { text, font: 'body', size: EM, paint: { fill: { role: 'ink' } } }, at: { pos: [4, 2, 0] } } },
});

function sessionRasterized(steps: JsonObject[]): number[] {
  requireMacos();
  const answer = linesOf(CANVAS_RENDER, 'session', [{ look: LOOK, steps }])[0]!;
  if (answer['ok'] === false && answer['code'] === 'unsupported_platform') expect.fail('INCONCLUSIVE: deep-canvas-render answers unsupported_platform; this is not a pass');
  expect(answer['ok'], `the session answers ok: ${JSON.stringify(answer).slice(0, 400)}`).toBe(true);
  const out = arr(answer['steps'], 'session steps');
  expect(out.length, 'one report per step').toBe(steps.length);
  return out.map((s, k) => num(obj(s, `steps[${k}]`)['rasterized'], `steps[${k}].rasterized`));
}

describe('AC4 zooming text from 12 px to 256 px performs 0 CPU glyph rasterizations on the GPU path (#1481)', () => {
  it('AC4 a session zooming one label from 12 px to 256 px a em over 60 steps rasterizes 0 glyphs on the CPU on every zooming step', () => {
    expect(zoomOf(0) * EM).toBeCloseTo(START_PX, 9);
    expect(zoomOf(ZOOM_STEPS - 1) * EM).toBeCloseTo(END_PX, 9);
    const steps: JsonObject[] = Array.from({ length: ZOOM_STEPS }, (_, k) => ({ t: k * 16, frames: 1, view: { zoom: zoomOf(k), theme: 'light' }, ...(k === 0 ? { doc: textDoc('HIMN') } : {}) }));
    const cpu = sessionRasterized(steps);
    const zooming = cpu.slice(1).map((n, i) => ({ step: i + 1, px: +(zoomOf(i + 1) * EM).toFixed(2), rasterized: n })).filter((s) => s.rasterized !== 0);
    expect(zooming, 'zooming steps that rasterized glyphs on the CPU').toEqual([]);
  }, 1_800_000);

  it('AC4 the session counter sees CPU rasterization: settled 12 px text that gains new letters each step rasterizes them', () => {
    const texts = ['HIMN', 'HIMNQ', 'HIMNQW', 'HIMNQWK'];
    const steps: JsonObject[] = texts.map((text, k) => ({ t: k * 16, frames: 1, view: { zoom: zoomOf(0), theme: 'light' }, doc: textDoc(text) }));
    const cpu = sessionRasterized(steps);
    expect(cpu.slice(1).every((n) => n >= 1), `each settled step with a new letter rasterizes it on the CPU, got ${JSON.stringify(cpu)}`).toBe(true);
  }, 600_000);
});
