// i896v: the hub core's replies to 40 one-item patches on a 2,700-item board, with no window (deep-show run): printed for a main/head comparison.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [bin] = process.argv.slice(2);
const DOC = '01JB96D0000000000000000001';
const ulid = (n) => `01JB96P${String(n).padStart(19, '0')}`;
const id = (i) => `r${String(i).padStart(5, '0')}`;
const N = 2700;
const document = { format: 1, profile: 'board', title: 'Bench board', description: 'A board of rects of one agent.', size: [480, 360],
  layers: { 'alpha-main': { writer: 'agent:thread-alpha', title: 'Alpha', order: 'a1' } }, items: {} };
for (let i = 0; i < N; i++) document.items[id(i)] = { id: id(i), kind: 'rect@1', layer: 'alpha-main', name: id(i), order: `b${String(i).padStart(5, '0')}`,
  params: { box: [0, 0, 6, 5], paint: { fill: { role: 'muted' } } }, at: { pos: [(i % 60) * 8, Math.floor(i / 60) * 8, 0] } };
const calls = Array.from({ length: 40 }, (_, k) => { const it = id((k * 53) % N);
  return { call: 'deep_show', session: 'sess-alpha', doc: DOC, patch: { patch: ulid(k + 1), doc: DOC, base: k, reason: 'visual check',
    ops: [k % 4 === 3 ? { op: 'set', id: it, path: `items/${it}/params/paint/fill/role`, value: 'accent' } : { op: 'set', id: it, path: `items/${it}/at/pos`, value: [k * 6, 300, 0] }] } }; });
const evidence = mkdtempSync(join(tmpdir(), 'i896v-'));
const scenario = { evidence, sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
  panels: { main: { rect: [0, 0, 480, 360] } }, docs: { [DOC]: { panel: 'main', document } }, calls };
const out = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 300_000 });
rmSync(evidence, { recursive: true, force: true });
const last = JSON.parse(out.stdout.trim().split('\n').at(-1));
for (const [k, r] of last.replies.entries()) console.log(JSON.stringify({ k, ...r }));
const { replies, ...rest } = last;
console.log(JSON.stringify({ rest: Object.keys(rest) }));
