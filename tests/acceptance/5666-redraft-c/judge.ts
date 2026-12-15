import { readFileSync } from 'node:fs';
import { decodePng, type Image } from '../377/helpers.ts';
import { doc, Replica, SESSION, textOf, type Box } from '../1498/helpers.ts';

export const TAG = { ac1: '#5666.4b0853fc', ac2: '#5666.e39311c2' } as const;
export const NO_ARABIC_FALLBACK = 'no_arabic_fallback';

const NOTE = doc('note');
const TEXT = textOf(NOTE, 'dd-note');
export const LINE = 'Paid in ريال سعودي and USD by March';
export const ARABIC_RUN = 'ريال سعودي';
export const RUN_FROM = TEXT.indexOf(LINE) < 0 ? -1 : TEXT.indexOf(LINE) + LINE.indexOf(ARABIC_RUN);
export const RUN_TO = RUN_FROM + ARABIC_RUN.length;

export interface Mark { box: Box; ink: number }
export interface Reading { region: Box; inked: number; marks: Mark[]; boxes: Mark[] }

export async function replicaOnNote(plant?: string): Promise<Replica> {
  const r = await Replica.launch(plant);
  await r.show(SESSION.note, NOTE);
  await r.openSession(SESSION.note);
  await r.visible({ item: 'dd-note' }, 'the note');
  return r;
}

export async function arabicRunRegion(r: Replica): Promise<Box> {
  const before = (await r.probe({ item: 'dd-note', offset: RUN_FROM - 1 }, 'the caret after "Paid in"')).box;
  const after = (await r.probe({ item: 'dd-note', offset: RUN_TO + 1 }, 'the caret before "and"')).box;
  const left = Math.min(before[0], after[0]) + 1;
  const right = Math.max(before[0], after[0]) - 1;
  const top = Math.min(before[1], after[1]);
  const bottom = Math.max(before[1] + before[3], after[1] + after[3]);
  const pad = Math.round((bottom - top) * 0.2);
  if (right - left < 10 || bottom - top < 6) throw Error(`the Arabic run's carets leave no room for it: ${JSON.stringify({ before, after })}`);
  return [left, top - pad, right - left, bottom - top + 2 * pad];
}

export async function windowScreenshot(r: Replica): Promise<Image> {
  const shot = await r.must('a screenshot of the replica\'s window', { call: 'screenshot', screenshot: { target: 'window' } });
  if (typeof shot.path !== 'string') throw Error(`the screenshot names no path: ${JSON.stringify(shot).slice(0, 300)}`);
  return decodePng(readFileSync(shot.path));
}

function pixel(image: Image, x: number, y: number): [number, number, number] {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
}

function commonestColor(image: Image, region: Box): [number, number, number] {
  const counts = new Map<string, number>();
  for (let y = region[1]; y < region[1] + region[3]; y++) {
    for (let x = region[0]; x < region[0] + region[2]; x++) {
      const key = pixel(image, x, y).join(',');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  return best.split(',').map(Number) as [number, number, number];
}

export function readRegion(image: Image, wanted: Box): Reading {
  const x0 = Math.max(0, wanted[0]);
  const y0 = Math.max(0, wanted[1]);
  const x1 = Math.min(image.width, wanted[0] + wanted[2]);
  const y1 = Math.min(image.height, wanted[1] + wanted[3]);
  const region: Box = [x0, y0, x1 - x0, y1 - y0];
  if (region[2] <= 0 || region[3] <= 0) throw Error(`the Arabic run's region ${JSON.stringify(wanted)} lies outside the ${image.width}×${image.height} screenshot`);
  const ground = commonestColor(image, region);
  const w = region[2];
  const h = region[3];
  const ink = new Uint8Array(w * h);
  let inked = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = pixel(image, x0 + x, y0 + y);
      if (Math.max(Math.abs(p[0] - ground[0]), Math.abs(p[1] - ground[1]), Math.abs(p[2] - ground[2])) > 80) {
        ink[y * w + x] = 1;
        inked++;
      }
    }
  }
  const seen = new Uint8Array(w * h);
  const marks: Mark[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!ink[start] || seen[start]) continue;
    let minX = w; let minY = h; let maxX = -1; let maxY = -1; let count = 0;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const at = stack.pop()!;
      const x = at % w;
      const y = (at - x) / w;
      count++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx;
          if (ink[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    marks.push({ box: [x0 + minX, y0 + minY, maxX - minX + 1, maxY - minY + 1], ink: count });
  }
  const isInk = (x: number, y: number): boolean => ink[(y - y0) * w + (x - x0)] === 1;
  return { region, inked, marks, boxes: marks.filter((m) => isMissingGlyphBox(m, isInk)) };
}

function isMissingGlyphBox(mark: Mark, isInk: (x: number, y: number) => boolean): boolean {
  const [bx, by, bw, bh] = mark.box;
  if (bw < 6 || bh < 9) return false;
  const band = 2;
  const share = (cells: number, hit: (i: number) => boolean): number => {
    let n = 0;
    for (let i = 0; i < cells; i++) if (hit(i)) n++;
    return n / cells;
  };
  const inkNearEdge = (x: number, y: number, ax: number, ay: number): boolean => {
    for (let k = 0; k < band; k++) if (isInk(x + ax * k, y + ay * k)) return true;
    return false;
  };
  const top = share(bw, (i) => inkNearEdge(bx + i, by, 0, 1));
  const bottom = share(bw, (i) => inkNearEdge(bx + i, by + bh - 1, 0, -1));
  const left = share(bh, (i) => inkNearEdge(bx, by + i, 1, 0));
  const right = share(bh, (i) => inkNearEdge(bx + bw - 1, by + i, -1, 0));
  const inset = Math.max(band + 1, Math.round(Math.min(bw, bh) / 5));
  let inside = 0;
  let filled = 0;
  for (let y = by + inset; y < by + bh - inset; y++) {
    for (let x = bx + inset; x < bx + bw - inset; x++) {
      inside++;
      if (isInk(x, y)) filled++;
    }
  }
  const hollow = inside > 0 && filled / inside < 0.5;
  return hollow && Math.min(top, bottom, left, right) >= 0.8;
}

export function arabicRunFailure(reading: Reading): string | null {
  const where = `the Arabic run "${ARABIC_RUN}" (region ${JSON.stringify(reading.region)} of the screenshot)`;
  if (reading.boxes.length > 0) {
    return `${where} draws ${reading.boxes.length} missing-glyph box(es), at ${JSON.stringify(reading.boxes.map((b) => b.box))}`;
  }
  const area = reading.region[2] * reading.region[3];
  const letters = reading.marks.filter((m) => m.ink >= 4);
  if (reading.inked < area * 0.02 || letters.length < 4) {
    return `${where} draws too little ink for Arabic glyphs: ${reading.inked} inked pixels of ${area}, ${letters.length} separate marks`;
  }
  return null;
}

export async function judgeArabicRun(r: Replica): Promise<{ failure: string | null; reading: Reading }> {
  const region = await arabicRunRegion(r);
  const reading = readRegion(await windowScreenshot(r), region);
  return { failure: arabicRunFailure(reading), reading };
}
