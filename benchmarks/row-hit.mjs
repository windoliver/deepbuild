import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { png, store } from './game-state.mjs';

const DOC = '01JB2395B00000000000000001';
const MS = 705_600;
const SESSION = { s1: { thread: 'thread-2395', name: 'bench', process: { pid: 4100, start: 1000 } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #2395 budget fixture.' };
const ROWS = 10_000;
const PRESSES = 40;
const SIZE = [404, 408];
const PANEL = [0, 0, 808, 816];
const column = (dtype, values) => ({ dtype, len: values.length, data: Buffer.from((dtype === 'i32' ? Int32Array : Uint16Array).from(values).buffer).toString('base64') });
const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } };
const envelope = (id, items, assets) => ({ format: 1, id, profile: 'film', title: 'Presses', description: '#2395 budget: presses on a canvas.', size: SIZE, seed: 2395,
  camera: 'cam', transport: { span: '6s', frame_rate: [60, 1] }, items: { cam, ...items }, assets });

function rows(atlas) {
  const cells = Array.from({ length: ROWS }, (_, i) => [i % 100, Math.floor(i / 100)]);
  const set = { id: 'rows', kind: 'marks@1', name: 'Rows', order: 'a1', at: { pos: [4, 8, 0] }, params: {
    mark: 'image', n: ROWS, atlas: { asset: atlas, cell: [4, 8], padding: 1, draw: [4, 8], anchor: [0.5, 0.75] }, grid: { shape: 'square', cell: [4, 4] },
    columns: { cx: column('i32', cells.map(([cx]) => cx)), cy: column('i32', cells.map(([, cy]) => cy)), tile: column('u16', cells.map(([cx, cy]) => (cx + cy) % 2)) } } };
  return envelope('rows', { rows: set }, { rows_atlas: { sha256: atlas, license: LICENSE } });
}

const plain = () => envelope('plain', { r: { id: 'r', kind: 'rect@1', name: 'Rect', order: 'a1', params: { box: [0, 0, 400, 400], paint: { fill: { role: 'muted' } } }, at: { pos: [2, 4, 0] } } }, {});

function scenario(evidence, document, presses) {
  const calls = [{ call: 'deep_show', session: 's1', doc: DOC, document, include: ['issues'], at: MS }, { call: 'scope', panel: 'p1', at: 200 * MS }];
  for (let k = 0; k < presses; k++) {
    const pos = [PANEL[2] * (0.05 + 0.9 * ((k % 40) / 40)), PANEL[3] * (0.05 + 0.9 * ((k % 50) / 50))];
    const at = (1000 + 900 * k) * MS;
    calls.push({ call: 'input', panel: 'p1', event: { type: 'down', pos }, at }, { call: 'input', panel: 'p1', event: { type: 'up', pos }, at: at + 60 * MS });
  }
  return { evidence, sessions: SESSION, processes: PROCESSES, panels: { p1: { rect: PANEL } }, docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * MS, check: MS / 2 }, display: [1600, 900], calls };
}

export function rowHit({ release, once, runs }) {
  const fingerprint = release('deep-show', 'deep-show');
  const dir = mkdtempSync(join(tmpdir(), 'deep-row-hit-bench-'));
  try {
    let run = 0;
    const measured = runs(() => {
      const evidence = join(dir, `evidence-${run++}`);
      const atlas = store(evidence, png(8, 8, (x) => (x < 4 ? [64, 112, 72, 255] : [236, 196, 64, 255])));
      const wall = (document, presses) => {
        const started = performance.now();
        const answer = once('deep-show', ['run'], scenario(evidence, document, presses));
        const took = performance.now() - started;
        const r = answer.replies ?? [];
        if (r[0]?.outcome !== 'presented' || r.length !== 2 + 2 * presses) throw Error(`deep-show answered ${JSON.stringify(answer).slice(0, 1500)}`);
        return took;
      };
      const each = (document) => Math.max(0, wall(document, PRESSES) - wall(document, 0)) / (2 * PRESSES);
      const result = { row_hit_ms: each(rows(atlas)), plain_press_ms: each(plain()) };
      rmSync(evidence, { recursive: true, force: true });
      return result;
    });
    console.log(JSON.stringify({ task: 'canvas-row-hit', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
