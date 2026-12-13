import { describe, expect, it } from 'vitest';
import { built } from '../195/jobs/helpers.ts';
import { runTool } from '../2376/helpers.ts';
import { DOC, framesCall, framesOf, presented, putEvidence, runShow, scenario, showCall, useTemp, type JsonObject } from '../2386/helpers.ts';
import { AC6, LEGEND, LOOP_FRAMES, PALETTE, PIECE_FRAMES, POSES, ROWS_TOOL, STRIP_CELL, WALK_STRIP, filePngOf, flipbookPiece } from './fixtures.ts';

const TIMEOUT = 3_600_000;
const LOADED_PASSES = 3;
const D = { rows: DOC(23721), files: DOC(23722) };
const temp = useTemp();

interface Work { ran: number; allocs: number }
const workOf = (reply: JsonObject, what: string): Work[] =>
  framesOf(reply, PIECE_FRAMES, what).map((f) => ({ ran: Number(f['ran']), allocs: Number(f['allocs']) }));
const leastOf = (passes: Work[][]): Work[] =>
  passes[0]!.map((_, k) => ({ ran: Math.min(...passes.map((p) => p[k]!.ran)), allocs: Math.min(...passes.map((p) => p[k]!.allocs)) }));
const pixelHashesOf = (reply: JsonObject, what: string): string[] => framesOf(reply, LOOP_FRAMES, what).map((f) => String(f['pixel_hash']));
const listed = (w: Work[]): string => w.map((f) => `${f.ran}:${f.allocs}`).join(' ');

function framesWithMoreWork(rows: Work[], files: Work[]): string[] {
  return rows.flatMap((r, k) => (!(r.ran <= files[k]!.ran) || !(r.allocs <= files[k]!.allocs)
    ? [`frame ${k}: from rows ran ${r.ran}, allocs ${r.allocs}; from files ran ${files[k]!.ran}, allocs ${files[k]!.allocs}`]
    : []));
}

describe(`${AC6} a flipbook made from rows`, () => {
  it(`${AC6} once loaded, a piece playing a ${POSES}-pose walk made by sprite.rows runs no more operators and makes no more allocations in any of ${PIECE_FRAMES} frames than the same piece playing the walk from a PNG file`, async () => {
    const made = runTool(ROWS_TOOL, { palette: PALETTE, cell: STRIP_CELL, legend: LEGEND, frames: [WALK_STRIP] }, {});
    expect(made.refused, 'sprite.rows draws the walk').toBeNull();
    expect(Object.keys(made.outputs), 'sprite.rows writes the walk as frame.0').toContain('frame.0');
    const ev = temp();
    const rowsPiece = flipbookPiece('rows', putEvidence(ev, made.outputs['frame.0']!));
    const filesPiece = flipbookPiece('files', putEvidence(ev, filePngOf(WALK_STRIP)));
    const loaded = Array.from({ length: LOADED_PASSES }, () => [framesCall(D.rows, PIECE_FRAMES), framesCall(D.files, PIECE_FRAMES)]).flat();
    const r = runShow(await built('deep-show'), scenario(ev, [{ doc: D.rows, rect: [0, 0, 128, 128] }, { doc: D.files, rect: [160, 0, 128, 128] }], [
      showCall(D.rows, rowsPiece), showCall(D.files, filesPiece),
      framesCall(D.rows, PIECE_FRAMES), framesCall(D.files, PIECE_FRAMES),
      ...loaded,
      framesCall(D.rows, LOOP_FRAMES, true), framesCall(D.files, LOOP_FRAMES, true),
    ]), 'the walk played from rows and from a file');
    presented(r[0]!, 'the piece playing the walk made from rows');
    presented(r[1]!, 'the piece playing the walk from a file');
    const passes = r.slice(2, 4 + 2 * LOADED_PASSES).map((reply, i) => workOf(reply, `frames pass ${Math.floor(i / 2)} of the ${i % 2 ? 'files' : 'rows'} piece`));
    const [loadingRows, loadingFiles] = [passes[0]!, passes[1]!];
    const rows = leastOf(passes.slice(2).filter((_, i) => i % 2 === 0));
    const files = leastOf(passes.slice(2).filter((_, i) => i % 2 === 1));
    console.log(`${AC6} reading, ran:allocs a frame.\nloading, rows:  ${listed(loadingRows)}\nloading, files: ${listed(loadingFiles)}\nloaded (least of ${LOADED_PASSES} passes), rows:  ${listed(rows)}\nloaded (least of ${LOADED_PASSES} passes), files: ${listed(files)}`);
    const shown = { rows: pixelHashesOf(r[r.length - 2]!, 'the rows piece drawn'), files: pixelHashesOf(r[r.length - 1]!, 'the files piece drawn') };
    expect({ pictures: new Set(shown.rows).size, same: shown.rows.every((h, k) => h === shown.files[k]) }, `both pieces draw the same ${POSES} pictures over a loop of ${LOOP_FRAMES} frames: rows ${shown.rows.join(', ')}; files ${shown.files.join(', ')}`).toEqual({ pictures: POSES, same: true });
    expect(framesWithMoreWork(rows, files).slice(0, 12), 'no frame of the piece made from rows does more work than the same frame drawn from a file').toEqual([]);
  }, TIMEOUT);
});
