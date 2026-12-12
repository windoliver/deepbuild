import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import {
  accepted, coverage, glyphsOf, inkBox, pictureOf, run, type Colors, type Cover, type Glyph, type Image, type JsonObject,
} from '../1496/helpers.ts';

export {
  REPO, accepted, arr, decodePng, failsNaming, glyphsOf, inconclusive, needsMac, num, obj, pictureOf, run, str, useBin, type Glyph, type Image,
  type JsonObject, type JsonValue,
} from '../1496/helpers.ts';

export const TIMEOUT = 3_600_000;
export const SIZE = 13;
export const FLICKS = 705_600_000;
export const VSYNC = FLICKS / 60;
export const LOOK: JsonObject = { light: { ground: [0, 0, 0], ink: [255, 255, 255] } };
const WHITE_ON_BLACK: Colors = { ground: [0, 0, 0], ink: [255, 255, 255] };

export function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-1497-${prefix}-`));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export interface Label { id: string; text: string; pos: [number, number]; params?: JsonObject }

export function textItem(l: Label, order = 'a1'): JsonObject {
  return {
    id: l.id, kind: 'text@1', layer: 'main', name: l.id, order, at: { pos: [l.pos[0], l.pos[1], 0] },
    params: { text: l.text, font: 'body', size: SIZE, paint: { fill: { role: 'ink' } }, ...(l.params ?? {}) },
  };
}

export function page(id: string, size: [number, number], labels: Label[], channels?: JsonObject): JsonObject {
  return {
    format: 1, id, profile: channels ? 'film' : 'figure', title: `#1497 ${id}`, description: `The #1497 acceptance tests' document ${id}.`, size,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(labels.map((l, k) => [l.id, textItem(l, `a${String(k).padStart(3, '0')}`)])),
    ...(channels ? { transport: { span: '2s', frame_rate: '60/1' }, channels } : {}),
  };
}

export function drift(item: string, from: [number, number], to: [number, number]): JsonObject {
  return {
    drift: {
      target: `items/${item}/at/pos/1`, type: 'f32',
      keys: { a: { t: `${from[0]}s`, value: from[1], interp: 'linear' }, b: { t: `${to[0]}s`, value: to[1], interp: 'linear' } },
    },
  };
}

let drawn = 0;
export function line(dir: string, doc: JsonObject, zoom: number, extra: JsonObject = {}): JsonObject {
  drawn += 1;
  return { out: join(dir, `d${drawn}.png`), doc, look: LOOK, view: { zoom, theme: 'light' }, ...extra };
}

export interface Drawn { answer: JsonObject; image: Image }
export function draw(bin: string, command: 'render' | 'raster', lines: JsonObject[], what: string): Drawn[] {
  return run(bin, [command], lines).map((answer, k) => ({ answer, image: pictureOf(lines[k]!, answer, `${what}: ${command} line ${k + 1}`) }));
}

export function shapedGlyphs(bin: string, dir: string, doc: JsonObject, item: string, zoom: number): Glyph[] {
  const [answer] = run(bin, ['raster'], [line(dir, doc, zoom)]);
  return glyphsOf(accepted(answer!, `raster of ${String(doc['id'])}`), item, `raster of ${String(doc['id'])}`);
}

export const ink = (image: Image): Cover => coverage(image, WHITE_ON_BLACK);
export const at = (image: Image, x: number, y: number): number => image.rgba[(y * image.width + x) * 4]! / 255;

export interface BarRow { row: number; cover: number }
export function bottomBarRows(image: Image, g: Glyph, zoom: number, view: [number, number] = [0, 0]): { onBaseline: number; rows: BarRow[] } {
  const box = inkBox(g)!;
  const w = box.x1 - box.x0;
  const first = Math.ceil((box.x0 + 0.4 * w - view[0]) * zoom);
  const last = Math.floor((box.x0 + 0.9 * w - view[0]) * zoom) - 1;
  const baseline = Math.round((g.pen[1] - view[1]) * zoom);
  const rows: BarRow[] = [];
  for (let row = baseline - 4; row <= baseline + 1; row++) {
    let sum = 0;
    for (let x = first; x <= last; x++) sum += at(image, x, row);
    rows.push({ row, cover: last >= first ? sum / (last - first + 1) : NaN });
  }
  return { onBaseline: baseline - 1, rows };
}

export const PEAK_SHARE = 0.9;
export function bottomBarProblems(image: Image, glyphs: Glyph[], zoom: number, what: string, view: [number, number] = [0, 0]): string[] {
  const out: string[] = [];
  glyphs.forEach((g, k) => {
    const { onBaseline, rows } = bottomBarRows(image, g, zoom, view);
    const full = rows.filter((r) => r.cover >= PEAK_SHARE);
    const on = rows.find((r) => r.row === onBaseline)!;
    const shown = rows.map((r) => `row ${r.row} ${r.cover.toFixed(3)}`).join(', ');
    if (!(on.cover >= PEAK_SHARE)) out.push(`${what}: E ${k + 1}'s bottom bar: the row on the baseline, row ${on.row}, holds ${on.cover.toFixed(3)} of peak coverage, under ${PEAK_SHARE} (${shown})`);
    else if (full.length !== 1) out.push(`${what}: E ${k + 1}'s bottom bar spans ${full.length} rows at ${PEAK_SHARE} of peak coverage or more, not one (${shown})`);
  });
  return out;
}
