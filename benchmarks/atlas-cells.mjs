import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { png, store } from './game-state.mjs';

const DOC = '01JB2390B00000000000000001';
const SESSION = { s1: { thread: 'thread-2390', name: 'bench', process: { pid: 4100, start: 1000 } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #2390 budget fixture.' };
const ATLAS = [160, 120];
const CELL = 8;
const PER_ROW = ATLAS[0] / CELL;
const PAGE = 256;
const CALLS = 20;
const SIZE = [64, 32];
const column = (dtype, values) => ({ dtype, len: values.length, data: Buffer.from((dtype === 'f32' ? Float32Array : Uint16Array).from(values).buffer).toString('base64') });
const codeColor = (k) => [4 + 8 * (k % 32), 4 + 8 * Math.floor(k / 32), 200, 255];

function threeHundredCells(atlas) {
  const tiles = { id: 'tiles', kind: 'marks@1', name: 'Tiles', order: 'a1', params: {
    mark: 'image', n: 1, place: 'free', atlas: { asset: atlas, cell: [CELL, CELL], padding: 1 }, grid: { shape: 'square', cell: [16, 16] },
    columns: { x: column('f32', [32]), y: column('f32', [16]), tile: column('u16', [0]) } } };
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } };
  return { format: 1, id: 'three-hundred-cells', profile: 'film', title: 'Three hundred cells', description: '#2390 budget: an atlas of 300 cells of 8 px.', size: SIZE, seed: 2390,
    camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, items: { cam, tiles }, assets: { atlas: { sha256: atlas, license: LICENSE } } };
}

export function atlasCells({ release, once, runs }) {
  const fingerprint = release('deep-show', 'deep-show');
  const dir = mkdtempSync(join(tmpdir(), 'deep-atlas-cells-bench-'));
  try {
    let run = 0;
    const measured = runs(() => {
      const evidence = join(dir, `evidence-${run}`);
      const atlas = store(evidence, png(ATLAS[0], ATLAS[1], (x, y) => codeColor(Math.floor(y / CELL) * PER_ROW + Math.floor(x / CELL))));
      const shown = { call: 'deep_show', session: 's1', doc: DOC, document: threeHundredCells(atlas), include: ['issues', 'pixels'] };
      const answered = (asks) => {
        const start = performance.now();
        const answer = once('deep-show', ['run'], { evidence, sessions: SESSION, processes: PROCESSES, panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } }, calls: [shown, ...asks] });
        const ms = (performance.now() - start) / asks.length;
        const replies = (answer.replies ?? []).slice(1);
        if (replies.length !== asks.length || replies.some((reply) => reply.outcome === 'refused' || !reply.snapshots?.length)) throw Error(`deep-show answered ${JSON.stringify(answer).slice(0, 1500)}`);
        return { ms, replies };
      };
      const cells = { call: 'deep_show', session: 's1', doc: DOC, mode: 'atlas_cells', item: 'tiles', include: ['issues', 'pixels'] };
      const [page] = answered([cells]).replies;
      if (page.drawn?.length !== PAGE) throw Error(`the mode answered ${JSON.stringify(page).slice(0, 1500)}`);
      const plain = { call: 'render_back', session: 's1', doc: DOC, t: 0, rev: 1, size: [page.snapshots[0].w, page.snapshots[0].h] };
      const repeated = (ask) => answered(Array.from({ length: CALLS }, () => ask));
      const cellsFirst = run++ % 2 === 0;
      const first = repeated(cellsFirst ? cells : plain);
      const second = repeated(cellsFirst ? plain : cells);
      const [withCells, without] = cellsFirst ? [first, second] : [second, first];
      rmSync(evidence, { recursive: true, force: true });
      return {
        cells_256_added_ms: Math.max(0, withCells.ms - without.ms),
        no_mode_cells_drawn: without.replies.reduce((count, reply) => count + (reply.drawn?.length ?? 0), 0),
        plain_ms: without.ms,
      };
    });
    console.log(JSON.stringify({ task: 'canvas-atlas-cells', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
