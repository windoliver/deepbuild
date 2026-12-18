import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { col } from '../1653/helpers.ts';
import { runTool } from '../2376/helpers.ts';
import {
  REPO, encodeRgbaPng, framesCall, framesOf, presented, putEvidence, runShow, scenario, sha256, showCall, useTemp, type JsonObject,
} from '../2386/helpers.ts';

const AC6 = 'AC6 #2372.844a7868';
const TIMEOUT = 1_800_000;
const PIXEL = join(REPO, 'packages', 'jobs', 'asset-tools', 'pixel');
const FRAMES = 60;
const CELL = 16;
const PAD = 1;
const SHEET = 72;
const PAGE: [number, number] = [48, 48];
const PALETTE = ['#202030', '#6a3d7a', '#c0504d', '#e8a060', '#f4e8c8'];
const LEGEND: Record<string, number | 'none'> = { '.': 'none', k: 0, p: 1, r: 2, o: 3, w: 4 };
const LEGS: [number, number][] = [[6, 9], [5, 10], [6, 8], [7, 9]];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2372 acceptance tests.' };
const DOC = (n: number): string => `01JB2372D${String(n).padStart(17, '0')}`;
const temp = useTemp();

type Rgba = [number, number, number, number];
type Work = { ran: number; allocs: number };

function walkRows(f: number): string[] {
  const [left, right] = LEGS[f]!;
  return Array.from({ length: CELL }, (_, y) => Array.from({ length: CELL }, (_, x) => {
    if (y >= 2 && y <= 5 && x >= 6 && x <= 9) return y === 3 && x === 8 ? 'k' : y === 3 && x === 7 ? 'w' : 'o';
    if (y >= 6 && y <= 10 && x >= 5 && x <= 10) return y === 9 ? 'r' : 'p';
    if (y >= 11 && (x === left || x === right)) return 'k';
    return '.';
  }).join(''));
}

function walkPixel(f: number, x: number, y: number): Rgba {
  const entry = LEGEND[walkRows(f)[y]![x]!]!;
  if (entry === 'none') return [0, 0, 0, 0];
  const c = PALETTE[entry]!;
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
}

function walkSheetFile(): Buffer {
  const span = CELL + 2 * PAD;
  const inCell = (v: number): number => Math.min(CELL - 1, Math.max(0, v - PAD));
  return encodeRgbaPng(SHEET, SHEET, (x, y) => {
    const f = Math.floor(x / span);
    return y < span && f < LEGS.length ? walkPixel(f, inCell(x - f * span), inCell(y)) : [0, 0, 0, 0];
  });
}

function walkAtlasFromRows(): Buffer {
  const made = runTool(join(PIXEL, 'run-rows.mjs'), { palette: PALETTE, cell: [CELL, CELL], legend: LEGEND, frames: LEGS.map((_, f) => walkRows(f)) }, {});
  expect(made.refused, 'sprite.rows writes the 4-frame walk').toBeNull();
  const frames = LEGS.map((_, f) => made.outputs[`frame.${f}`]);
  expect(frames.every(Boolean) ? '' : `sprite.rows wrote ${Object.keys(made.outputs).join(', ') || 'nothing'}, not frame.0 to frame.3`).toBe('');
  const packed = runTool(join(PIXEL, 'run-atlas.mjs'), {
    inputs: Object.fromEntries(frames.map((b, f) => [`frame.${f}`, sha256(b!)])), cell: [CELL, CELL], padding: PAD, size: SHEET,
  }, { tiles: frames.map((b) => b!.toString('base64')) });
  expect(packed.refused, 'atlas.pack packs the walk the rows made').toBeNull();
  const index = JSON.parse(packed.outputs['index']?.toString('utf8') ?? '{}') as Record<string, number>;
  expect(LEGS.map((_, f) => index[`frame.${f}`]), 'atlas.pack places frame.0 to frame.3 as tiles 0 to 3, as the sheet file holds them').toEqual([0, 1, 2, 3]);
  return packed.outputs['atlas']!;
}

function walkPiece(id: string, atlas: string): JsonObject {
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
  const walk = {
    id: 'walk', kind: 'marks@1', name: 'Walk', order: 'a1', params: {
      mark: 'image', n: 1, atlas: { asset: atlas, cell: [CELL, CELL], margin: [PAD, PAD], separation: [2 * PAD, 2 * PAD], padding: PAD }, grid: { shape: 'square', cell: [CELL, CELL] },
      columns: { cx: col('i32', [1]), cy: col('i32', [1]), tile: col('u16', [0]), frames: col('u8', [LEGS.length]), frame_rate: { dtype: 'str', len: 1, data: ['8'] } },
    },
  };
  return {
    format: 1, id, profile: 'film', title: `#2372 ${id}`, description: `The #2372 acceptance walk, played as a flipbook ${id}.`, size: PAGE, seed: 2372, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] }, items: { cam, walk }, assets: { walk_sheet: { sha256: atlas, license: LICENSE } },
  } as unknown as JsonObject;
}

function deepShow(): string {
  const path = join(process.env['DEEP_BIN_DIR'] ?? join(REPO, 'target', 'debug'), 'deep-show');
  if (!existsSync(path)) expect.fail(`BLOCKED: no deep-show at ${path} (README: Run it); this is not a pass`);
  return path;
}

function twoPassesOfWork(evidence: string, n: number, document: JsonObject, what: string): { loading: Work[]; settled: Work[] } {
  const r = runShow(deepShow(), scenario(evidence, [{ doc: DOC(n), rect: [0, 0, 288, 192] }], [showCall(DOC(n), document), framesCall(DOC(n), FRAMES), framesCall(DOC(n), FRAMES)]), what);
  presented(r[0]!, what);
  const work = (reply: JsonObject, pass: string): Work[] => framesOf(reply, FRAMES, `${what}, ${pass}`).map((f) => ({ ran: Number(f['ran']), allocs: Number(f['allocs']) }));
  return { loading: work(r[1]!, 'first pass'), settled: work(r[2]!, 'second pass') };
}

const spread = (xs: number[]): string => `${Math.min(...xs)}–${Math.max(...xs)} (sum ${xs.reduce((a, b) => a + b, 0)})`;
const passText = (w: Work[]): string => `ran ${spread(w.map((x) => x.ran))}, allocs ${spread(w.map((x) => x.allocs))}`;

function gainsOver(rows: Work[], file: Work[], pass: string, allocs: boolean): string[] {
  return rows.flatMap((w, k) => {
    const f = file[k]!;
    const gains = !Number.isFinite(w.ran + w.allocs + f.ran + f.allocs) || w.ran > f.ran || (allocs && w.allocs > f.allocs);
    return gains ? [`${pass}, frame ${k}: from rows ran ${w.ran}, allocs ${w.allocs}; from the file ran ${f.ran}, allocs ${f.allocs}`] : [];
  });
}

describe(`${AC6} a flipbook made from rows gains no work per frame over one drawn from files`, () => {
  it(`${AC6} a piece playing a 4-frame walk written as rows and packed into an atlas runs no more operators in any frame, and once a first pass of ${FRAMES} frames has loaded its atlas makes no more allocations in any of the next ${FRAMES}, than one playing the same walk from a sheet file`, () => {
    const ev = temp();
    const fromRows = putEvidence(ev, walkAtlasFromRows());
    const fromFile = putEvidence(ev, walkSheetFile());
    const rows = twoPassesOfWork(ev, 1, walkPiece('from rows', fromRows), 'the walk made from rows');
    const file = twoPassesOfWork(ev, 2, walkPiece('from a sheet file', fromFile), 'the walk from a sheet file');
    console.log(`${AC6}: from rows (${fromRows.slice(0, 12)}): first pass ${passText(rows.loading)}, second pass ${passText(rows.settled)}; from a sheet file (${fromFile.slice(0, 12)}): first pass ${passText(file.loading)}, second pass ${passText(file.settled)}`);
    const more = [...gainsOver(rows.loading, file.loading, 'first pass', false), ...gainsOver(rows.settled, file.settled, 'second pass', true)];
    expect(more.slice(0, 10), 'no frame of the walk made from rows does more work than the same frame of the walk from a file').toEqual([]);
  }, TIMEOUT);
});
