import { execFile } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';
import { LOOK, coverage, gpuReplies, layersCall, readLayers, type Image, type JsonObject, type LayerReading, type Renderer, type Side } from '../385/helpers.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const PLANT_NO_EDGE_COVERAGE = 'paths_without_edge_coverage';
export const PLANT_TRIANGLES_APART = 'triangles_covered_apart';

export type Box = [number, number, number, number];

let built: Promise<string> | undefined;
let binDir = '';

function buildDeepGpu(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const args = ['cargo', 'build', '--locked', '-q', '--bin', 'deep-gpu'];
    execFile(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(Error(`BLOCKED: scripts/lease ${args.join(' ')} failed: ${String(stderr).trim().slice(-3000) || error.message}`));
        return;
      }
      try {
        binDir = mkdtempSync(join(tmpdir(), 'deep-5703-bin-'));
        const bin = join(binDir, 'deep-gpu');
        copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-gpu'), bin);
        resolve(bin);
      } catch (e) {
        reject(e as Error);
      }
    });
  });
  return built;
}

export function useDeepGpu(): () => string {
  let bin = '';
  beforeAll(async () => {
    bin = await buildDeepGpu();
  }, 3_600_000);
  afterAll(() => {
    if (binDir) rmSync(binDir, { recursive: true, force: true });
    binDir = '';
  });
  return () => bin;
}

export function useOut(): () => string {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5703-out-'));
  });
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  return () => dir;
}

const MAIN = { main: { writer: 'agent-a', title: 'Main', order: 'a1' } };
const item = (id: string, kind: string, order: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, kind, layer: 'main', name: id, order, params, ...extra });

export const TRIANGLE = 'triangle';
export const GLYPH = 'glyph';
export const TRIANGLE_POINTS: [number, number][] = [[16.37, 128.3], [100.61, 128.3], [58.49, 38.83]];
export const TRIANGLE_BOX: Box = [14, 36, 104, 132];
export const GLYPH_TEXT = 'W';
export const GLYPH_SIZE = 120;

export function triangleAndGlyphDoc(): JsonObject {
  const d = `M ${TRIANGLE_POINTS.map(([x, y]) => `${x} ${y}`).join(' L ')} Z`;
  return {
    format: 1, id: 'jagged-5703', profile: 'figure', title: 'A triangle and a large glyph', description: 'A filled triangle whose edges lie off the pixel grid and one 120 px glyph, in one writer layer.', size: [256, 200],
    layers: MAIN,
    items: {
      [TRIANGLE]: item(TRIANGLE, 'path@1', 'a0', { d, paint: { fill: { role: 'disc' } } }),
      [GLYPH]: item(GLYPH, 'text@1', 'a1', { text: GLYPH_TEXT, font: 'mono', size: GLYPH_SIZE, box: { w: 100, h: 176 } }, { at: { pos: [144.3, 12, 0] } }),
    },
  };
}

export const SQUARE = 'square';
export const SQUARE_BOX: Box = [24, 24, 104, 104];
export const SQUARE_OPACITY = 0.5;
export const SQUARE_ROLE = 'accent';

export function translucentSquareDoc(): JsonObject {
  const [x0, y0, x1, y1] = SQUARE_BOX;
  return {
    format: 1, id: 'square-5703', profile: 'figure', title: 'A translucent square', description: 'A square filled in a translucent color, which deep-shell draws as two triangles along its diagonal.', size: [128, 128],
    layers: MAIN,
    items: {
      [SQUARE]: item(SQUARE, 'path@1', 'a0', { d: `M ${x0} ${y0} L ${x1} ${y0} L ${x1} ${y1} L ${x0} ${y1} Z`, paint: { fill: { role: SQUARE_ROLE, opacity: SQUARE_OPACITY } } }),
    },
  };
}

export function drawLayer(bin: string, out: string, doc: JsonObject, by: Renderer[], planted?: string): LayerReading | string {
  const [reply] = gpuReplies(bin, out, [layersCall(doc, LOOK, by)], planted ? ['--planted', planted] : []);
  const layers = readLayers(out, reply!, String(doc['id']));
  const main = layers.get('main');
  return main ?? `BLOCKED: the layers reply holds no layer main, only ${JSON.stringify([...layers.keys()])}`;
}

export function sideOrBlocked(reading: LayerReading, r: Renderer, who: string): Side | string {
  const s = reading.drawn[r];
  if (s === undefined) return `BLOCKED: ${who} (${r}) has no side in the layers reply`;
  if (!('image' in s)) return `BLOCKED: ${who} (${r}) refused the layer: ${JSON.stringify(s).slice(0, 400)}`;
  return s as Side;
}

export function onlyInside(image: Image, [x0, y0, x1, y1]: Box): Image {
  const rgba = new Uint8Array(image.rgba.length);
  for (let y = Math.max(0, y0); y < Math.min(image.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x++) {
    const o = (y * image.width + x) * 4;
    for (let c = 0; c < 4; c++) rgba[o + c] = image.rgba[o + c]!;
  }
  return { width: image.width, height: image.height, rgba };
}

export function coverageProblems(name: string, mine: Image, theirs: Image): string[] {
  const ref = coverage(theirs);
  if (!(ref.sum > 0)) return [`BLOCKED: ${name}: Vello CPU covers nothing, so there is no reading to compare with`];
  const c = coverage(mine);
  const problems: string[] = [];
  if (!(Math.abs(c.sum - ref.sum) <= 0.02 * ref.sum)) problems.push(`${name}: summed coverage ${c.sum.toFixed(2)} by deep-shell against ${ref.sum.toFixed(2)} by Vello CPU, ${((100 * (c.sum - ref.sum)) / ref.sum).toFixed(2)}% apart, more than 2%`);
  const off = Math.hypot(c.cx - ref.cx, c.cy - ref.cy);
  if (!(off <= 0.1)) problems.push(`${name}: coverage centroid (${c.cx.toFixed(3)}, ${c.cy.toFixed(3)}) by deep-shell against (${ref.cx.toFixed(3)}, ${ref.cy.toFixed(3)}) by Vello CPU, ${off.toFixed(3)} device px apart, more than 0.1`);
  return problems;
}

export function triangleAndGlyphProblems(bin: string, out: string, planted?: string): string[] {
  const reading = drawLayer(bin, out, triangleAndGlyphDoc(), ['gpui', 'vello_cpu'], planted);
  if (typeof reading === 'string') return [reading];
  const shell = sideOrBlocked(reading, 'gpui', 'deep-shell');
  const vello = sideOrBlocked(reading, 'vello_cpu', 'Vello CPU');
  const blocked = [shell, vello].filter((s): s is string => typeof s === 'string');
  if (blocked.length) return blocked;
  const [s, v] = [shell as Side, vello as Side];
  const problems = coverageProblems(TRIANGLE, onlyInside(s.image, TRIANGLE_BOX), onlyInside(v.image, TRIANGLE_BOX));
  const run = `${GLYPH}:glyphs`;
  const shellGlyph = s.runs.get(run);
  const velloGlyph = v.runs.get(run);
  if (!shellGlyph) problems.push(`BLOCKED: ${GLYPH}: deep-shell lists no glyph run ${run}; it lists ${JSON.stringify([...s.runs.keys()])}`);
  if (!velloGlyph) problems.push(`BLOCKED: ${GLYPH}: Vello CPU lists no glyph run ${run}; it lists ${JSON.stringify([...v.runs.keys()])}`);
  if (shellGlyph && velloGlyph) problems.push(...coverageProblems(GLYPH, shellGlyph, velloGlyph));
  return problems;
}

export function distanceToDiagonal(x: number, y: number): number {
  const [x0, y0, x1, y1] = SQUARE_BOX;
  const [cx, cy] = [x + 0.5, y + 0.5];
  const along = (ax: number, ay: number, bx: number, by: number): number => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(ax + t * dx - cx, ay + t * dy - cy);
  };
  return Math.min(along(x0, y0, x1, y1), along(x1, y0, x0, y1));
}

export interface Offender { x: number; y: number; premultiplied: number[]; diagonal: number }

export function squareProblems(bin: string, out: string, planted?: string): { problems: string[]; offenders: Offender[]; inside: number } {
  const reading = drawLayer(bin, out, translucentSquareDoc(), ['gpui'], planted);
  if (typeof reading === 'string') return { problems: [reading], offenders: [], inside: 0 };
  const shell = sideOrBlocked(reading, 'gpui', 'deep-shell');
  if (typeof shell === 'string') return { problems: [shell], offenders: [], inside: 0 };
  const image = shell.image;
  const [x0, y0, x1, y1] = SQUARE_BOX;
  const alpha = 255 * SQUARE_OPACITY;
  const pixels: { x: number; y: number; p: number[] }[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * image.width + x) * 4;
    const a = image.rgba[o + 3]!;
    pixels.push({ x, y, p: [0, 1, 2].map((c) => (image.rgba[o + c]! * a) / 255).concat(a) });
  }
  if (pixels.every(({ p }) => p[3] === 0)) return { problems: [`BLOCKED: ${SQUARE}: deep-shell drew nothing inside the square`], offenders: [], inside: pixels.length };
  const sorted = (c: number): number[] => pixels.map(({ p }) => p[c]!).sort((a, b) => a - b);
  const median = [0, 1, 2, 3].map((c) => sorted(c)[pixels.length >> 1]!);
  const offenders: Offender[] = [];
  for (const { x, y, p } of pixels) {
    const apart = Math.max(...p.map((v, c) => Math.abs(v - median[c]!)));
    if (apart > 1 || Math.abs(p[3]! - alpha) > 1) offenders.push({ x, y, premultiplied: p.map((v) => Math.round(v * 10) / 10), diagonal: distanceToDiagonal(x, y) });
  }
  if (offenders.length === 0) return { problems: [], offenders, inside: pixels.length };
  const worst = offenders.reduce((w, o) => (Math.abs(o.premultiplied[3]! - alpha) > Math.abs(w.premultiplied[3]! - alpha) ? o : w));
  const how = worst.premultiplied[3]! < alpha ? 'lighter, a seam' : 'heavier, painted twice';
  return {
    problems: [`${SQUARE}: ${offenders.length} of ${pixels.length} pixels inside the square are not one color (premultiplied ${JSON.stringify(median)}, alpha ${alpha} for opacity ${SQUARE_OPACITY}); worst (${worst.x}, ${worst.y}) ${JSON.stringify(worst.premultiplied)}, ${how}, ${worst.diagonal.toFixed(2)} px from a diagonal`],
    offenders,
    inside: pixels.length,
  };
}
