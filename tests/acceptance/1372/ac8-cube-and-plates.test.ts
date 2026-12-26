import { join } from 'node:path';
import { describe, it } from 'vitest';
import { CUBE_AT, CUBE_CAM, VIEW_PX, cubeDoc, platesDoc, visibleCubeFaces } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, fmt, none, pdfAt, pixelsAt, plantedFails, presented, receiptOf, run, scenario, show, snapshotOf, svgAt, useShow } from './helpers.ts';
import type { P2, Subpath } from './pdf.ts';
import { readPng, rgbAt } from './png.ts';
import { rasterizeFills } from './svg.ts';

const ID = AC[8];
const shows = useShow();
const [CUBE, PLATES] = [docId(1), docId(2)];
const CUBE_ITEMS = ['cube', 'ball'];
const PLATE_ITEMS = ['plate-a', 'plate-b'];
const CORNER_MM = 0.01;
const MISMATCH = 0.01;

function cornersOf(s: Subpath): P2[] {
  const out: P2[] = [];
  for (const p of s.points) if (!out.length || Math.hypot(p[0] - out[out.length - 1]![0], p[1] - out[out.length - 1]![1]) > 1e-4) out.push(p);
  if (out.length > 1 && Math.hypot(out[0]![0] - out[out.length - 1]![0], out[0]![1] - out[out.length - 1]![1]) <= 1e-4) out.pop();
  return out;
}
const near = (a: P2, b: P2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= CORNER_MM;

function cubeFailures(paths: { item: string | null; subpaths: Subpath[] }[], format: string): string[] {
  const out: string[] = [];
  const mine = paths.filter((p) => p.item === 'cube');
  if (mine.length !== 3) out.push(`item cube: ${mine.length} paths in the ${format}, not 3`);
  const quads = mine.map((p) => (p.subpaths.length === 1 && p.subpaths[0]!.closed ? cornersOf(p.subpaths[0]!) : null));
  quads.forEach((q, k) => { if (q === null) out.push(`item cube: path ${k + 1} in the ${format} is not one closed path`); });
  for (const face of visibleCubeFaces(CUBE_CAM, CUBE_AT)) {
    const match = quads.some((q) => q !== null && q.length === 4 && face.every((v) => q.some((c) => near(c, v))) && q.every((c) => face.some((v) => near(c, v))));
    if (!match) out.push(`item cube: no path in the ${format} has the corners ${face.map((v) => `(${fmt(v[0])}, ${fmt(v[1])})`).join(' ')} mm within ${CORNER_MM}`);
  }
  return out;
}

const classOf = (rgb: [number, number, number] | null): number => {
  if (!rgb) return 0;
  const [r, g, b] = rgb;
  if (r > 50 && r > 1.5 * Math.max(g, b)) return 1;
  if (b > 50 && b > 1.5 * Math.max(r, g)) return 2;
  return 0;
};

function viewFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const [cubeSvg, cubePdf, platesSvg] = [join(folder, 'cube.svg'), join(folder, 'cube.pdf'), join(folder, 'plates.svg')];
  const r = run(shows.bin(), scenario(evidence, [CUBE, PLATES], [
    show(CUBE, cubeDoc()), show(PLATES, platesDoc()), exportPage(CUBE, cubeSvg, 'svg'), exportPage(CUBE, cubePdf, 'pdf'), exportPage(PLATES, platesSvg, 'svg'), pixelsAt(PLATES),
  ]), 'the cube and the crossing plates', plant);
  attempt(out, 'the cube', () => presented(r[0]!, 'the cube seen from a corner'));
  attempt(out, 'the plates', () => presented(r[1]!, 'the crossing plates'));
  attempt(out, 'the cube in SVG', () => { receiptOf(r[2]!, 'the cube\'s SVG export'); out.push(...cubeFailures(svgAt(cubeSvg, CUBE_ITEMS, 'the cube\'s SVG').paths, 'SVG')); });
  attempt(out, 'the cube in PDF', () => { receiptOf(r[3]!, 'the cube\'s PDF export'); const page = pdfAt(cubePdf, 'the cube\'s PDF')[0]; out.push(...(page ? cubeFailures(page.paths, 'PDF') : ['the cube\'s PDF has no page'])); });
  const back = attempt(out, 'the render-back', () => readPng(snapshotOf(evidence, r[5]!, 'the plates\' render-back')));
  if (!back) return out;
  const total = back.width * back.height;
  const want = new Uint8Array(total);
  const seen = [0, 0, 0];
  for (let y = 0; y < back.height; y++) for (let x = 0; x < back.width; x++) { const c = classOf(rgbAt(back, x, y)); want[y * back.width + x] = c; seen[c]!++; }
  if (seen[1]! < 0.02 * total || seen[2]! < 0.02 * total) out.push(`the render-back shows ${fmt((100 * seen[1]!) / total, 1)}% red plate and ${fmt((100 * seen[2]!) / total, 1)}% blue plate, so it cannot judge the crossing`);
  attempt(out, 'the plates', () => {
    receiptOf(r[4]!, 'the plates\' SVG export');
    const page = svgAt(platesSvg, PLATE_ITEMS, 'the plates\' SVG');
    for (const id of PLATE_ITEMS) if (!page.paths.some((p) => p.item === id)) out.push(`item ${id}: no path in the SVG`);
    const drawn = rasterizeFills(page, 600, classOf);
    if (drawn.width !== back.width || drawn.height !== back.height || back.width !== VIEW_PX[0]) { out.push(`the SVG at 600 dpi is ${drawn.width} × ${drawn.height} px and the render-back ${back.width} × ${back.height}, not ${VIEW_PX[0]} square`); return; }
    let differ = 0;
    for (let k = 0; k < total; k++) if (drawn.cls[k] !== want[k]) differ++;
    if (differ > MISMATCH * total) out.push(`the SVG's coverage differs from the render-back at 600 dpi on ${fmt((100 * differ) / total, 2)}% of pixels, over ${MISMATCH * 100}%`);
  });
  return out;
}

describe(`${ID} a 3D view of unlit items exports as depth-sorted paths split where faces cross`, () => {
  it(`${ID} a 1 m cube seen from a corner exports as 3 closed paths at the projected vertices within 0.01 mm with no back face, and two interpenetrating plates' SVG matches the render-back's coverage at 600 dpi within 1% of pixels`, () => {
    none(viewFailures(), 'the cube and the plates export as the view shows them');
  }, TIMEOUT);

  it(`${ID} a planted export that draws back faces, and one that sorts crossing plates whole without splitting them, each fail`, () => {
    plantedFails(viewFailures('draws_back_faces'), 'paths in the SVG, not 3', 'draws_back_faces');
    plantedFails(viewFailures('sorts_without_split'), 'differs from the render-back', 'sorts_without_split');
  }, TIMEOUT);
});
