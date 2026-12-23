import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { png, store } from './game-state.mjs';

const FRAMES = 300;
const SLIDE = 6 * 15;
const ROWS = 10_000;
const ARRAYS = { f32: Float32Array, i32: Int32Array, u16: Uint16Array };
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export const column = (dtype, values) => ({ dtype, len: values.length, data: Buffer.from(ARRAYS[dtype].from(values).buffer).toString('base64') });
export const host = (issue) => ({ sessions: { s1: { thread: `thread-${issue}`, name: 'bench', process: { pid: 4100, start: 1000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }] });
export const asset = (issue, sha256) => ({ sha256, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: `The #${issue} budget fixture.` } });
export const film = (issue, { id, title, says, size, span = '6s' }, items, assets) => ({ format: 1, id, profile: 'film', title, description: `#${issue} budget: ${says}`, size, seed: issue, camera: 'cam', transport: { span, frame_rate: [60, 1] },
  items: { cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [size[0] / 2, size[1] / 2, 0], view_width: size[0] } }, ...items }, assets });
export const answered = (answer) => Error(`deep-show answered ${JSON.stringify(answer).slice(0, 1500)}`);

export const twoTiles = () => png(8, 8, (x) => (x < 4 ? [64, 112, 72, 255] : [236, 196, 64, 255]));
export function gridRows(atlas, draw) {
  const cells = Array.from({ length: ROWS }, (_, i) => [i % 100, Math.floor(i / 100)]);
  return { id: 'rows', kind: 'marks@1', name: 'Rows', order: 'a1', at: { pos: [4, 8, 0] }, params: {
    mark: 'image', n: ROWS, atlas: { asset: atlas, cell: [4, 8], padding: 1, ...(draw ? { draw: [4, 8], anchor: [0.5, 0.75] } : {}) },
    grid: { shape: 'square', cell: [4, 4] },
    columns: { cx: column('i32', cells.map(([cx]) => cx)), cy: column('i32', cells.map(([, cy]) => cy)), tile: column('u16', cells.map(([cx, cy]) => (cx + cy) % 2)) } } };
}

export function slidingRows({ release, once, runs }, { field, issue, says, still, panel, picture, rows }) {
  const fingerprint = release('deep-show', 'deep-show');
  const dir = mkdtempSync(join(tmpdir(), `deep-atlas-${field}-bench-`));
  const size = [still[0] + SLIDE, still[1]];
  const doc = (n) => `01JB${issue}B${String(n).padStart(17, '0')}`;
  const document = (atlas, added) => ({ ...film(issue, { id: added ? `rows-${field}` : 'rows-plain', title: 'Rows', says, size }, { rows: rows(atlas, added) }, { rows_atlas: asset(issue, atlas) }),
    channels: { slide: { target: 'items/rows/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 4, interp: 'linear' }, k1: { t: '6s', value: 4 + SLIDE, interp: 'linear' } } } } });
  try {
    let run = 0;
    const measured = runs(() => {
      const evidence = join(dir, `evidence-${run}`);
      const atlas = store(evidence, picture());
      const order = run++ % 2 === 0 ? [1, 2] : [2, 1];
      const calls = order.flatMap((n) => [
        { call: 'deep_show', session: 's1', doc: doc(n), document: document(atlas, n === 1), include: ['issues'] },
        { call: 'frames', doc: doc(n), count: FRAMES, step: '1f', pixels: false },
      ]);
      const panels = { p1: { rect: [0, 0, ...panel] }, p2: { rect: [0, 0, ...panel] } };
      const answer = once('deep-show', ['run'], { evidence, ...host(issue), panels, docs: { [doc(1)]: { panel: 'p1' }, [doc(2)]: { panel: 'p2' } }, calls });
      const r = answer.replies ?? [];
      if (r[0]?.outcome !== 'presented' || r[2]?.outcome !== 'presented' || [r[1], r[3]].some((f) => f?.frames?.length !== FRAMES)) throw answered(answer);
      const ms = (n) => median(r[2 * order.indexOf(n) + 1].frames.slice(1).map((f) => f.frame_ms));
      rmSync(evidence, { recursive: true, force: true });
      return { [`${field}_rows_frame_ms`]: Math.max(0, ms(1) - ms(2)), plain_frame_ms: ms(2) };
    });
    console.log(JSON.stringify({ task: `canvas-atlas-${field}`, fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
