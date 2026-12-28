import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { SHOW_BIN, showBinary } from '../3262/side.mjs';

export { showBinary };

export const AC = { 1: 'AC1 #4215.cde4b4d2', 2: 'AC2 #4215.d56504e8', 3: 'AC3 #4215.c08bd2fe', 4: 'AC4 #4215.9d6dc037' };

export const SESSION = '0a421500-0000-4000-8000-000000000001';
export const SESSIONS = { [SESSION]: { thread: SESSION, name: 'Claude Code: a panel of many documents', process: { pid: 0, start: 0 } } };
export const PANELS = { main: { rect: [0, 0, 800, 600] }, tucked: { rect: [0, 0, 800, 600], visible: false } };
export const SIZE = [320, 200];
export const docId = (n) => `01JB4215D${String(n).padStart(17, '0')}`;
export const patchId = (n) => `01JB4215P${String(n).padStart(17, '0')}`;

const rect = (id, name, box, order, role = 'ink') => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });

export function figure(n) {
  const items = [
    rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
    rect('bar-build', 'Build bar', [16, 60, 40 + (n % 240), 16], 'a1'),
    rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
    rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
    rect('mark-a', 'Mark A', [200 + (n % 100), 20, 8, 8], 'a4'),
    rect('mark-b', 'Mark B', [16, 160, 8 + Math.floor(n / 100), 8], 'a5'),
  ];
  return { format: 1, profile: 'board', title: `Release readiness ${n}`, description: `Release readiness ${n}, drawn by a test agent.`, size: SIZE, items: Object.fromEntries(items.map((i) => [i.id, i])) };
}

export const show = (doc, document) => ({ call: 'deep_show', session: SESSION, doc, t: '0s', size: SIZE, include: ['issues'], document });
export const renderBack = (doc, rev) => ({ call: 'render_back', session: SESSION, doc, t: 0, rev, size: SIZE });
export const query = (doc) => ({ call: 'deep_query', session: SESSION, doc, what: 'rows', cap: 50 });
export const patch = (doc, base, n) => ({ call: 'deep_show', session: SESSION, doc, patch: { patch: patchId(n), doc, base, reason: 'a #4215 test patch', ops: [{ op: 'set', id: 'bar-tests', path: 'items/bar-tests/params/box', value: [16, 90, 100 + n, 16] }] } });

export const world = (evidence, count, panel = 'main') => ({
  evidence, sessions: SESSIONS, record: {}, panels: PANELS, packs: [],
  docs: Object.fromEntries(Array.from({ length: count }, (_, i) => [docId(i + 1), { panel }])),
});

const stop = (child) => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { } };

export function openSide(bin = SHOW_BIN) {
  const child = spawn(bin, ['canvas'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { value = { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
    waiting.shift()?.(value);
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const wake of waiting.splice(0)) wake({ ok: false, code: 'canvas_core_exited', said: said.trim() }); });
  return {
    send(line) {
      return new Promise((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
        waiting.push(done);
        child.stdin.write(`${JSON.stringify(line)}\n`);
      });
    },
    async timed(line) {
      const t0 = performance.now();
      const answer = await this.send(line);
      return { answer, ms: performance.now() - t0 };
    },
    async close() { stop(child); await ended; },
  };
}

export function scratch() {
  const tmp = mkdtempSync('/tmp/dh4215-');
  const evidence = join(tmp, 'evidence');
  mkdirSync(evidence);
  return { tmp, evidence, remove: () => rmSync(tmp, { recursive: true, force: true }) };
}

export const fileOf = (evidence, sha) => join(evidence, sha.slice(0, 2), sha.slice(2));

export function pictures(presented) {
  const layers = Array.isArray(presented?.layers) ? presented.layers : [];
  return [...new Set(layers.map((l) => l?.picture).filter((p) => typeof p === 'string'))];
}

export function removePictures(evidence, shas) {
  for (const sha of shas) rmSync(fileOf(evidence, sha), { force: true });
}

export const rasterized = (evidence, shas) => shas.filter((sha) => existsSync(fileOf(evidence, sha))).length;

export const blocked = (text) => Error(`BLOCKED: ${text}`);

export async function panelOf(side, evidence, count) {
  const set = await side.send({ world: world(evidence, count) });
  if (set.ok !== true) throw blocked(`the canvas core refused the world: ${JSON.stringify(set).slice(0, 600)}`);
  let last;
  for (let i = 1; i <= count; i++) {
    last = await side.send({ call: show(docId(i), figure(i)) });
    if (last?.reply?.outcome !== 'presented') throw blocked(`the show of document ${i} of ${count} wasn't presented: ${JSON.stringify(last).slice(0, 600)}`);
  }
  return last;
}

export async function panelOfMany(side, evidence, count) {
  const tucked = await side.send({ world: world(evidence, count, 'tucked') });
  if (tucked.ok !== true) throw blocked(`the canvas core refused the world: ${JSON.stringify(tucked).slice(0, 600)}`);
  for (let i = 1; i <= count; i++) {
    const shown = await side.send({ call: show(docId(i), figure(i)) });
    if (shown?.reply?.rev !== 1) throw blocked(`the show of document ${i} of ${count} on the hidden panel made no revision 1: ${JSON.stringify(shown).slice(0, 600)}`);
  }
  const set = await side.send({ world: world(evidence, count) });
  if (set.ok !== true) throw blocked(`the canvas core refused the world with every document on the main panel: ${JSON.stringify(set).slice(0, 600)}`);
}

export const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
