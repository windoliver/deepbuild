import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  Driver, MS, REPO, SEC, SLOTS, arr, at, cellOf, childEnv, gridOf, isObject, num, obj, openCall, sleep, str, terminalPlugin, tmp, useOut, useShow,
  waitFor, withServe,
} from '../402/helpers.ts';
import type { Grid, JsonObject, JsonValue, Serve, World } from '../402/helpers.ts';

export { Driver, MS, REPO, SEC, SLOTS, arr, at, cellOf, childEnv, gridOf, isObject, num, obj, openCall, sleep, str, terminalPlugin, tmp, useOut, useShow, waitFor, withServe };
export type { Grid, JsonObject, JsonValue, Serve, World };

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const ESC = '\u001b';
export const CSI = `${ESC}[`;
export const SYNC_ON = `${CSI}?2026h`;
export const SYNC_OFF = `${CSI}?2026l`;
export const MIB = 1024 * 1024;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function terminalWorld(evidence: string, panels: Record<string, string>, planted?: string): World {
  return {
    evidence, panels: Object.fromEntries(Object.keys(panels).map((p, i) => [p, SLOTS[i]!])), plugins: { terminals: terminalPlugin(panels) }, ...(planted ? { planted } : {}),
  };
}

export const feedOf = (chunks: string[], from: number, every: number): { at: number; text: string }[] => chunks.map((text, i) => ({ at: from + i * every, text }));

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
export const graphemesOf = (s: string): string[] => [...segmenter.segment(s)].map((x) => x.segment);

export interface CellReading { g: string; w: number | null; continuation: boolean | null }
export function cellReading(reply: JsonObject | undefined, what: string): CellReading {
  const r = obj(reply, what);
  return {
    g: str(r['g'], `${what}: g`),
    w: typeof r['w'] === 'number' ? r['w'] : null,
    continuation: typeof r['continuation'] === 'boolean' ? r['continuation'] : null,
  };
}

export interface ExpectedCell { g: string; w: 1 | 2 | 0 }
export interface ExpectedRow { text: string; widths: string }
export function expectedCells(row: ExpectedRow, cols: number, what: string): ExpectedCell[] {
  expect(row.widths.length, `${what}: the fixture gives one width per column`).toBe(cols);
  const gs = graphemesOf(row.text);
  const out: ExpectedCell[] = [];
  let k = 0;
  for (let x = 0; x < cols; x++) {
    const d = row.widths[x];
    if (d === '0') { out.push({ g: '', w: 0 }); continue; }
    const g = gs[k++] ?? ' ';
    if (d === '2') {
      expect(row.widths[x + 1], `${what}: column ${x + 1} continues the wide cell at ${x}`).toBe('0');
      out.push({ g, w: 2 });
    } else out.push({ g, w: 1 });
  }
  expect(k >= gs.length, `${what}: the fixture's widths place every grapheme of ${JSON.stringify(row.text)}`).toBe(true);
  return out;
}

const blank = (g: string): boolean => g === '' || g === ' ';
export const describeCell = (c: CellReading): string => `${JSON.stringify(c.g)} (w ${c.w === null ? 'missing' : c.w}${c.continuation ? ', a continuation' : ''})`;
const describeExpected = (e: ExpectedCell): string => (e.w === 0 ? 'the continuation of the wide cell before it' : `${JSON.stringify(e.g)} (w ${e.w})`);

export function cellProblem(got: CellReading, want: ExpectedCell): boolean {
  if (want.w === 0) return got.continuation !== true || !blank(got.g);
  if (got.continuation === true) return true;
  if (blank(want.g) ? !blank(got.g) : got.g !== want.g) return true;
  if (got.w === null) return want.w !== 1;
  return got.w !== want.w;
}

export function firstCellMismatch(label: string, want: ExpectedCell[][], read: (x: number, y: number) => CellReading): string | null {
  for (let y = 0; y < want.length; y++) {
    for (let x = 0; x < want[y]!.length; x++) {
      const e = want[y]![x]!;
      const g = read(x, y);
      if (cellProblem(g, e)) return `${label}: cell (${x}, ${y}) holds ${describeCell(g)}, where the expected grid has ${describeExpected(e)}`;
    }
  }
  return null;
}

export interface Fixture {
  stream: string; synthetic: boolean; imitates: string; cols: number; rows: number; chunks: string[];
  expect: { cursor: { x: number; y: number }; alt_screen: boolean; history: number | null; rows: ExpectedRow[] };
}
export function corpus(): Fixture[] {
  const dir = join(SUITE, 'fixtures', 'corpus');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);
}

export interface Glyph { col: number; x: number; g: string }
export function glyphRows(reply: JsonObject | undefined, what: string): { cell: [number, number]; rows: Glyph[][] } {
  const r = obj(reply, what);
  const cell = arr(r['cell'], `${what}: cell (the cell's size in px)`).map((v, i) => num(v, `${what}: cell[${i}]`));
  const rows = arr(r['glyphs'], `${what}: glyphs (where the painter places each glyph)`).map((row, y) => arr(row, `${what}: glyphs[${y}]`).map((v, i) => {
    const o = obj(v, `${what}: glyphs[${y}][${i}]`);
    return { col: num(o['col'], `${what}: glyphs[${y}][${i}].col`), x: num(o['x'], `${what}: glyphs[${y}][${i}].x`), g: str(o['g'], `${what}: glyphs[${y}][${i}].g`) };
  }));
  return { cell: [cell[0]!, cell[1]!], rows };
}

export interface Buffer3 { cap: number; peak: number; dropped: number }
export function parserOf(reply: JsonObject | undefined, what: string): { params: Buffer3; control: Buffer3; osc: Buffer3 } {
  const p = obj(obj(reply, what)['parser'], `${what}: parser (the parser's buffers)`);
  const one = (k: string): Buffer3 => {
    const b = obj(p[k], `${what}: parser.${k}`);
    return { cap: num(b['cap'], `${what}: parser.${k}.cap`), peak: num(b['peak'], `${what}: parser.${k}.peak`), dropped: num(b['dropped'], `${what}: parser.${k}.dropped`) };
  };
  return { params: one('params'), control: one('control'), osc: one('osc') };
}

export interface Scroll { top: number; bottom: number; n: number }
export interface PatchRow { y: number; text: string }
export interface Patch { raw: JsonValue; scroll: Scroll[]; rows: PatchRow[] }
export interface Update { revision: number; rows: number | null; patch: Patch | null }
export function updatesWithPatches(reply: JsonObject | undefined, what: string): Update[] {
  return arr(obj(reply, what)['updates'], `${what}: updates`).map((v, i) => {
    const u = obj(v, `${what}: updates[${i}]`);
    const raw = u['patch'];
    let patch: Patch | null = null;
    if (isObject(raw)) {
      const scroll = arr(raw['scroll'] ?? [], `${what}: updates[${i}].patch.scroll`).map((s, k) => {
        const o = obj(s, `${what}: updates[${i}].patch.scroll[${k}]`);
        return { top: num(o['top'], 'scroll.top'), bottom: num(o['bottom'], 'scroll.bottom'), n: num(o['n'], 'scroll.n') };
      });
      const rows = arr(raw['rows'] ?? [], `${what}: updates[${i}].patch.rows`).map((r, k) => {
        const o = obj(r, `${what}: updates[${i}].patch.rows[${k}]`);
        return { y: num(o['y'], 'rows.y'), text: str(o['text'], 'rows.text') };
      });
      patch = { raw, scroll, rows };
    }
    return { revision: num(u['revision'], `${what}: updates[${i}].revision`), rows: typeof u['rows'] === 'number' ? u['rows'] : null, patch };
  });
}
export const patchBytes = (p: Patch): number => Buffer.byteLength(JSON.stringify(p.raw), 'utf8');

export function applyPatch(screen: string[], p: Patch): string[] {
  const out = [...screen];
  for (const s of p.scroll) {
    const span = out.slice(s.top, s.bottom + 1);
    const k = Math.min(Math.abs(s.n), span.length);
    const blanks = Array.from({ length: k }, () => '');
    const moved = s.n >= 0 ? [...span.slice(k), ...blanks] : [...blanks, ...span.slice(0, span.length - k)];
    out.splice(s.top, span.length, ...moved);
  }
  for (const r of p.rows) out[r.y] = r.text;
  return out;
}

export function rssBytes(pid: number): number | null {
  try {
    if (process.platform === 'linux') {
      const m = /^VmRSS:\s+(\d+)\s+kB/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
      return m ? Number(m[1]) * 1024 : null;
    }
    const kb = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim());
    return Number.isFinite(kb) && kb > 0 ? kb * 1024 : null;
  } catch {
    return null;
  }
}

export function coloredLine(n: number, cols: number): { bytes: string; text: string } {
  const runs = 8;
  const each = cols / runs;
  let bytes = '';
  let text = '';
  for (let k = 0; k < runs; k++) {
    const label = `${String(n).padStart(9, '0')}:${k}`;
    const piece = (label + '#'.repeat(each)).slice(0, each);
    bytes += `${CSI}38;5;${(n * runs + k) % 256};48;5;${(n + k * 31) % 256}m${piece}`;
    text += piece;
  }
  return { bytes: `${bytes}${CSI}0m\n`, text };
}

const COMMON = `
const fs = require('node:fs');
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function writeAll(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  let off = 0;
  while (off < buf.length) {
    try { off += fs.writeSync(1, buf, off); }
    catch (e) { if (e.code === 'EAGAIN') { sleepMs(1); continue; } throw e; }
  }
}
`;

const COLORED_WRITER = `${COMMON}
const coloredLine = ${coloredLine.toString()};
const CSI = '\\u001b[';
const [bytes, cols, first, ready, go, done] = process.argv.slice(2);
const total = Number(bytes), width = Number(cols), screen = Number(first);
let n = 1, sent = 0, chunk = '';
for (; n <= screen; n++) { const l = coloredLine(n, width).bytes; chunk += l; sent += Buffer.byteLength(l); }
writeAll(chunk);
fs.writeFileSync(ready, String(n - 1));
while (!fs.existsSync(go)) sleepMs(20);
chunk = '';
for (; sent < total; n++) {
  const l = coloredLine(n, width).bytes;
  chunk += l;
  sent += Buffer.byteLength(l);
  if (chunk.length > 65536) { writeAll(chunk); chunk = ''; }
}
writeAll(chunk);
fs.writeFileSync(done, String(n - 1));
setInterval(() => {}, 1000);
`;

const REPLAY = `${COMMON}
const steps = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const done = process.argv[3];
for (const s of steps) { writeAll(s.text); sleepMs(s.after_ms); }
fs.writeFileSync(done, '1');
setInterval(() => {}, 1000);
`;

export function coloredWriter(dir: string, bytes: number, cols: number, screenRows: number, name: string): { program: { argv: string[]; env: Record<string, string>; cwd: string }; ready: string; go: string; done: string } {
  const path = join(dir, 'colored-writer.cjs');
  if (!existsSync(path)) writeFileSync(path, COLORED_WRITER);
  const [ready, go, done] = ['ready', 'go', 'done'].map((k) => join(dir, `${name}.${k}`)) as [string, string, string];
  return { program: { argv: [process.execPath, path, String(bytes), String(cols), String(screenRows), ready, go, done], env: childEnv(), cwd: dir }, ready, go, done };
}

export function replayProgram(dir: string, name: string, steps: { text: string; after_ms: number }[]): { program: { argv: string[]; env: Record<string, string>; cwd: string }; done: string } {
  const path = join(dir, 'replay.cjs');
  if (!existsSync(path)) writeFileSync(path, REPLAY);
  const script = join(dir, `${name}.steps.json`);
  writeFileSync(script, JSON.stringify(steps));
  const done = join(dir, `${name}.done`);
  return { program: { argv: [process.execPath, path, script, done], env: childEnv(), cwd: dir }, done };
}

const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12'];
export function referenceMacProblem(): string | null {
  if (process.platform !== 'darwin') return `this is ${process.platform}, not macOS`;
  let model = '';
  try { model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { model = ''; }
  return REFERENCE_MODELS.includes(model) ? null : `not a reference Mac (Mac15,7 or Mac15,12): hw.model is ${model || 'unknown'}`;
}
