import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const mode = process.argv[2];
if (mode !== 'sheets' && mode !== 'plain') {
  console.error('usage: node tests/acceptance/919/budget-run.mjs sheets | plain');
  process.exit(2);
}
const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const show = join(target, 'debug', 'deep-show');
if (!existsSync(show)) {
  console.error(`BLOCKED: no ${show}; build it with cargo build --locked --bin deep-show`);
  process.exit(2);
}

const EFFECTS = 12;
const FRAMES = 30;
const FRAME = 23_520_000;
const DOC = '01JB919B000000000000000001';
const order = (k) => `a${String(k).padStart(3, '0')}`;
const items = { cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: order(0), params: { projection: 'orthographic', target: [600, 150, 0], view_width: 1200 } } };
const channels = {};
for (let e = 0; e < EFFECTS; e++) {
  const [cx, cy] = [50 + 100 * (e % 12), 150];
  items[`fx${e}`] = { id: `fx${e}`, kind: 'group@1', name: `Effect ${e}`, order: order(1 + 5 * e), params: {} };
  const sparks = { up: [1, -1], down: [1, 1], left: [0, -1], right: [0, 1] };
  Object.entries(sparks).forEach(([name, [axis, sign]], s) => {
    const id = `fx${e}-${name}`;
    const start = [cx - 3, cy - 3];
    items[id] = { id, kind: 'rect@1', name: `Spark ${id}`, order: order(2 + 5 * e + s), parent: `fx${e}`, params: { box: [...start, 6, 6], paint: { fill: { role: 'accent' } } } };
    channels[id] = { target: `items/${id}/params/box/${axis}`, type: 'f32', keys: { k0: { t: '0s', value: start[axis], interp: 'linear' }, k1: { t: '0.5s', value: start[axis] + 44 * sign, interp: 'linear' } } };
  });
}
const document = { format: 1, id: 'effects-919', profile: 'film', title: 'Twelve effects', description: 'Twelve one-second bursts: the #919 budget piece.', size: [1200, 300], camera: 'cam', items, channels, transport: { span: '1s', frame_rate: [30, 1] } };

const dir = mkdtempSync(join(tmpdir(), 'deep-919-budget-'));
const work = mode === 'sheets'
  ? Array.from({ length: EFFECTS }, (_, e) => ({ call: 'export', doc: DOC, out: join(dir, `fx${e}.json`), range: ['0f', `${FRAMES}f`], frame_rate: [30, 1], video: { codec: 'sheet' }, sheet: { item: `fx${e}` } }))
  : Array.from({ length: FRAMES }, (_, k) => ({ call: 'eval', doc: DOC, t: k * FRAME, pixels: true }));
const scenario = {
  evidence: dir, sessions: {},
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }],
  panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
  calls: [{ call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] }, ...work],
};
const r = spawnSync(show, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
rmSync(dir, { recursive: true, force: true });
let answer = null;
try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() ?? ''); } catch { answer = null; }
const replies = answer?.ok === true && Array.isArray(answer.replies) ? answer.replies.slice(1) : [];
const cells = replies.map((reply) => reply?.receipt?.sheet?.cell);
const done = replies.length === work.length && (mode === 'plain' ? replies.every((reply) => reply?.outcome === 'evaluated' && reply?.snapshots?.length === 1) : replies.every((reply) => reply?.outcome === 'exported') && cells.every((c) => Array.isArray(c) && c[0] === 96 && c[1] === 96));
if (r.status !== 0 || !done) {
  const said = answer?.ok === true ? answer.replies.map((reply) => ({ outcome: reply?.outcome, code: reply?.code, issues: reply?.issues, cell: reply?.receipt?.sheet?.cell })) : answer ?? r.stdout;
  console.error(`the ${mode} run didn't ${mode === 'sheets' ? 'export every effect in 96 × 96 cells' : 'draw every frame'}: exit ${r.status}, ${JSON.stringify(said).slice(0, 2500)} ${(r.stderr ?? '').slice(-800)}`);
  process.exit(1);
}
console.log(JSON.stringify({ work: mode === 'sheets' ? { sheets: EFFECTS, frames: EFFECTS * FRAMES } : { frames: FRAMES } }));
