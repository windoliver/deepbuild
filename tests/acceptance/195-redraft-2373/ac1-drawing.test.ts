import { describe, expect, it } from 'vitest';
import { TOOL, deep, job, openWorld, shaOf, statusOf, stored, type World } from '../125/jobs/helpers.ts';
import { AC, ASSET_TOOLS, TIMEOUT, blank, firstWhere, naming, offGrid, pixelAt, pixelChecks, png, put, registersPixelGrid, rgbOf, sha256, show, unpng } from '../195/sprites/helpers.ts';

const PALETTE = [
  '#0b0d14', '#262b44', '#3e4a6b', '#5b6ee1', '#8fb8de', '#e8eef2', '#7a3b2e', '#c46a3d',
  '#e9b66d', '#f4e3b5', '#2f5d3a', '#4f9a4a', '#9bd16b', '#6b2f5d', '#b5487a', '#7d7d7d',
];
const GREEN = rgbOf('#4f9a4a');
const EYE = rgbOf('#0b0d14');
const SIZE = 32;
const FRAMES = 4;
const SOFT = 2;
const PARAMS = { prompt: 'a green slime, side view', frames: FRAMES, size: [SIZE, SIZE], pixel: { cell: 16, palette: PALETTE } };
const DRAW = { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify(PARAMS), inputs: [] };

function slimeWithAnEye(i: number, antiAliased: boolean): Buffer {
  const f = blank(SIZE, SIZE);
  const [cx, cy, r] = [13.3 + i, 16.6, 11.2];
  const inside = (x: number, y: number): boolean => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!antiAliased) { if (inside(x + 0.5, y + 0.5)) put(f, x, y, GREEN); continue; }
    let covered = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) covered++;
    if (covered === 16) put(f, x, y, (x + y) % 3 === 0 ? [GREEN[0] - 2, GREEN[1] + 3, GREEN[2] - 2] : GREEN);
    else if (covered > 0) put(f, x, y, GREEN, Math.round((255 * covered) / 16));
  }
  put(f, 16 + i, 13, EYE);
  return png(f);
}
const recorded = (): Buffer[] => Array.from({ length: FRAMES }, (_, i) => slimeWithAnEye(i, i === SOFT));
const firstSoft = (frame: Buffer): [number, number] => firstWhere(unpng(frame), (p) => p[3]! > 0 && p[3]! < 255)!;
const softFrame = new RegExp(`frame\\.${SOFT}\\b|\\bframe ${SOFT + 1}\\b`);

async function drawingWorld(plant?: string): Promise<World> {
  await registersPixelGrid();
  const w = await openWorld(plant ? { plant } : {});
  const installed = await deep(w, ['install', ASSET_TOOLS]);
  expect(installed.code, `deep install packages/jobs/asset-tools beside meshgen: ${installed.out}`).toBe(0);
  const frames = recorded();
  w.provider.script = () => ({ files: Object.fromEntries(frames.map((b, i) => [`frame_${i}`, b])) });
  return w;
}

describe(`${AC[1]} a drawing job with pixel snaps every frame to the palette and the grid (redraft 2373)`, () => {
  it(`${AC[1]} a drawing with pixel {cell: 16, palette: 16 fixture colors} of a slime with a 1 px eye answers frames of palette colors with alpha 0 or 255 where the provider's third frame has anti-aliased edges, which fail pixel.grid with pixel.soft_alpha at its first soft pixel and are never kept (redraft 2373)`, async () => {
    const frames = recorded();
    const [x, y] = firstSoft(frames[SOFT]!);
    const checks = await pixelChecks();
    const raw = await checks.gridHolds(frames.map((bytes, i) => ({ name: `frame.${i}`, bytes })), PALETTE, 16);
    expect(naming(raw, 'pixel.soft_alpha', softFrame, pixelAt(x, y)), `pixel.grid fails the recorded frames with pixel.soft_alpha naming frame.${SOFT} and (${x}, ${y}): ${raw.join(' | ') || 'no failure'}`).not.toEqual([]);
    const w = await drawingWorld();
    const r = await job(w, DRAW);
    expect(statusOf(r), `the drawing is done: ${r.text.slice(0, 1500)}`).toBe('done');
    const problems: string[] = [];
    for (let i = 0; i < FRAMES; i++) {
      const bytes = stored(w, shaOf(r, `frame.${i}`));
      if (!bytes) { problems.push(`frame.${i} isn't in the evidence store: ${show(r.value.outputs, 600)}`); continue; }
      const img = unpng(bytes);
      if (img.width !== SIZE || img.height !== SIZE) problems.push(`frame.${i} is ${img.width} × ${img.height}, not ${SIZE} × ${SIZE}`);
      problems.push(...offGrid(img, PALETTE).slice(0, 3).map((p) => `frame.${i}: ${p}`));
    }
    expect(problems, 'every answered frame is 32 × 32, each pixel alpha 0 or 255 and each opaque pixel a palette color').toEqual([]);
    expect(stored(w, sha256(frames[SOFT]!)), `the provider's anti-aliased frame ${sha256(frames[SOFT]!)} isn't kept`).toBeNull();
  }, TIMEOUT);

  it(`${AC[1]} planted drawing_unsnapped answers the provider's frames of the slime with a 1 px eye as delivered, and the run fails pixel.grid with pixel.soft_alpha naming the third frame and its first soft pixel, keeping no frame (redraft 2373)`, async () => {
    const frames = recorded();
    const [x, y] = firstSoft(frames[SOFT]!);
    const w = await drawingWorld('drawing_unsnapped');
    const r = await job(w, DRAW);
    expect(statusOf(r), `the unsnapped drawing isn't done: ${r.text.slice(0, 1500)}`).not.toBe('done');
    expect(r.value.check, `the run fails at the output check pixel.grid: ${r.text.slice(0, 1500)}`).toBe('pixel.grid');
    const reason = String(r.value.reason ?? r.text);
    expect(/pixel\.soft_alpha/.test(reason) && softFrame.test(reason) && pixelAt(x, y).test(reason), `the failure names pixel.soft_alpha, frame.${SOFT} and (${x}, ${y}): ${reason.slice(0, 1500)}`).toBe(true);
    const kept = frames.map((b) => sha256(b)).filter((s) => stored(w, s));
    expect(kept, 'none of the delivered frames is kept where an item could name it').toEqual([]);
  }, TIMEOUT);
});
