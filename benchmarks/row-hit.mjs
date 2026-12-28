import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { answered, asset, film, gridRows, host, twoTiles } from './atlas-rows.mjs';
import { store } from './game-state.mjs';

const DOC = '01JB2395B00000000000000001';
const MS = 705_600;
const HOST = host(2395);
const PRESSES = 40;
const PANEL = [0, 0, 808, 816];
const pressed = (id, items, assets) => film(2395, { id, title: 'Presses', says: 'presses on a canvas.', size: [404, 408] }, items, assets);
const rows = (atlas) => pressed('rows', { rows: gridRows(atlas, true) }, { rows_atlas: asset(2395, atlas) });
const plain = () => pressed('plain', { r: { id: 'r', kind: 'rect@1', name: 'Rect', order: 'a1', params: { box: [0, 0, 400, 400], paint: { fill: { role: 'muted' } } }, at: { pos: [2, 4, 0] } } }, {});

function scenario(evidence, document, presses) {
  const calls = [{ call: 'deep_show', session: 's1', doc: DOC, document, include: ['issues'], at: MS }, { call: 'scope', panel: 'p1', at: 200 * MS }];
  for (let k = 0; k < presses; k++) {
    const pos = [PANEL[2] * (0.05 + 0.9 * ((k % 40) / 40)), PANEL[3] * (0.05 + 0.9 * ((k % 50) / 50))];
    const at = (1000 + 900 * k) * MS;
    calls.push({ call: 'input', panel: 'p1', event: { type: 'down', pos }, at }, { call: 'input', panel: 'p1', event: { type: 'up', pos }, at: at + 60 * MS });
  }
  return { evidence, ...HOST, panels: { p1: { rect: PANEL } }, docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * MS, check: MS / 2 }, display: [1600, 900], calls };
}

export function rowHit({ release, once, runs }) {
  const fingerprint = release('deep-show', 'deep-show');
  const dir = mkdtempSync(join(tmpdir(), 'deep-row-hit-bench-'));
  try {
    let run = 0;
    const measured = runs(() => {
      const evidence = join(dir, `evidence-${run++}`);
      const atlas = store(evidence, twoTiles());
      const wall = (document, presses) => {
        const started = performance.now();
        const answer = once('deep-show', ['run'], scenario(evidence, document, presses));
        const took = performance.now() - started;
        const r = answer.replies ?? [];
        if (r[0]?.outcome !== 'presented' || r.length !== 2 + 2 * presses) throw answered(answer);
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
