import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import { REPO, arr, isObject, namedIn, names, num, obj, pngOf, show, str, type Image, type JsonObject, type JsonValue } from '../535/helpers.ts';

export { REPO, arr, encodeRgbaPng, failsNaming, getEvidence, none, num, obj, putEvidence, sha256, show, str, type Image, type JsonObject, type JsonValue } from '../535/helpers.ts';
export { inconclusive, judge, lane, loadNow, median, releaseBin, timingProblem, useBin, type Load } from '../2386/helpers.ts';

export const AC = {
  1: '#2390.027bad87',
  2: '#2390.a2332498',
  3: '#2390.baae46b9',
  4: '#2390.75e08f1b',
  5: '#2390.0614d72e',
  6: '#2390.c523bc27',
  7: '#2390.71949e88',
} as const;
export const TIMEOUT = 1_800_000;
export const MODE = 'atlas_cells';
export type Planted = 'atlas_cells_down_columns' | 'atlas_cells_ignore_gaps' | 'atlas_cells_one_row_off' | 'atlas_cells_next_none';

export type Pt = [number, number];
export type Box = [number, number, number, number];
export type Rgb = [number, number, number];

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });
  return () => { const dir = mkdtempSync(join(tmpdir(), 'deep-2390-')); made.push(dir); return dir; };
}

export const SESSION = 'sess-2390';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-2390', name: 'Agent: atlas cells', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB2390D${String(n).padStart(17, '0')}`;

export interface Shown { doc: string; document: JsonObject }
export const cellsCall = (doc: string, item: string, from?: number): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, mode: MODE, item, include: ['issues', 'pixels'], ...(from === undefined ? {} : { from }) });
export const renderBackCall = (doc: string, size: Pt): JsonObject => ({ call: 'render_back', session: SESSION, doc, t: 0, rev: 1, size: [...size] });

export function scenario(evidence: string, shown: Shown[], asks: JsonObject[], planted?: Planted): JsonObject {
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  shown.forEach((s, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] }; docs[s.doc] = { panel: `p${i + 1}` }; });
  const shows = shown.map((s): JsonObject => ({ call: 'deep_show', session: SESSION, doc: s.doc, document: s.document, include: ['issues', 'pixels'] }));
  return { evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs, ...(planted ? { planted } : {}), calls: [...shows, ...asks] };
}

interface Answer { ok: boolean; replies: JsonObject[]; said: string }
export function answerOf(bin: string, staged: JsonObject, what: string): Answer {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(staged)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-show run did not finish: ${run.error.message}`);
  const lines = (run.stdout ?? '').split('\n').filter((line) => line !== '');
  let parsed: JsonValue = null;
  try { parsed = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { parsed = null; }
  expect(isObject(parsed), `${what}: deep-show run answers one JSON line (exit ${String(run.status)}); stdout: ${(run.stdout ?? '').slice(0, 600)}; stderr: ${(run.stderr ?? '').slice(-1200)}`).toBe(true);
  const out = parsed as JsonObject;
  return { ok: out['ok'] === true, replies: Array.isArray(out['replies']) ? out['replies'].filter(isObject) : [], said: show(out, 400) };
}

export function repliesOf(bin: string, evidence: string, shown: Shown[], asks: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  const all = answerOf(bin, scenario(evidence, shown, asks, planted), what);
  if (!all.ok) {
    const alone = answerOf(bin, scenario(evidence, shown, []), `${what}: the documents alone`);
    expect(alone.ok, `${what}: the fixture's documents are shown without the mode: ${alone.said}`).toBe(true);
    const asked = planted ? `the planted ${planted} and mode ${MODE}` : `mode ${MODE}`;
    const missing = planted ? `the planted ${planted} or mode ${MODE} is not there` : `render-back's closed list of modes holds no ${MODE}`;
    expect.fail(`${what}: deep-show run refuses the scenario that asks for ${asked} (${all.said}) and answers the same documents without ${planted ? 'them' : 'it'}: ${missing}`);
  }
  expect(all.replies.length, `${what}: one reply per call`).toBe(shown.length + asks.length);
  shown.forEach((s, i) => {
    const reply = all.replies[i]!;
    expect(reply['outcome'], `${what}: the fixture document ${s.doc} is presented: ${show(reply['issues'] ?? reply, 1500)}`).toBe('presented');
  });
  return all.replies;
}

export function snapshotOf(reply: JsonObject, evidence: string, what: string): { sha: string; picture: Image } {
  const snaps = arr(reply['snapshots'], `${what}: snapshots (${show(reply, 600)})`);
  expect(snaps.length, `${what}: a snapshot`).toBeGreaterThan(0);
  const snap = obj(snaps[0], `${what}: snapshots[0]`);
  const sha = str(snap['sha256'], `${what}: snapshots[0].sha256`);
  const picture = pngOf(evidence, sha, what);
  expect([picture.width, picture.height], `${what}: the snapshot's PNG is the w × h its row gives`).toEqual([num(snap['w'], `${what}: snapshots[0].w`), num(snap['h'], `${what}: snapshots[0].h`)]);
  return { sha, picture };
}

export interface Cell { index: number; name: string | null; box: Box; atlasRect: Box; empty: boolean }
export interface Page { cells: Cell[]; total: number; next: number | null; picture: Image; sha: string }

function whole(v: JsonValue | undefined, what: string): number {
  const n = num(v, what);
  expect(Number.isInteger(n) && n >= 0, `${what} is a whole number, got ${n}`).toBe(true);
  return n;
}
function boxOf(v: JsonValue | undefined, what: string): Box {
  const list = arr(v, what);
  expect(list.length, `${what} is [x, y, w, h]`).toBe(4);
  return list.map((n, i) => whole(n, `${what}[${i}]`)) as Box;
}
const noneOr = <T>(v: JsonValue | undefined, read: (v: JsonValue) => T): T | null => (v === undefined || v === null ? null : read(v));

export function pageOf(reply: JsonObject, evidence: string, what: string): Page {
  expect(reply['outcome'], `${what}: mode ${MODE} draws its snapshot: ${show(reply, 1200)}`).toBe('presented');
  const { sha, picture } = snapshotOf(reply, evidence, what);
  const cells = arr(reply['drawn'], `${what}: drawn`).map((row, i): Cell => {
    const r = obj(row, `${what}: drawn[${i}]`);
    expect(typeof r['empty'], `${what}: drawn[${i}].empty is a boolean, got ${show(r['empty'])}`).toBe('boolean');
    return {
      index: whole(r['index'], `${what}: drawn[${i}].index`),
      name: noneOr(r['name'], (v) => str(v, `${what}: drawn[${i}].name`)),
      box: boxOf(r['box'], `${what}: drawn[${i}].box`),
      atlasRect: boxOf(r['atlas_rect'], `${what}: drawn[${i}].atlas_rect`),
      empty: r['empty'] === true,
    };
  });
  return { cells, total: whole(reply['cells'], `${what}: cells`), next: noneOr(reply['next'], (v) => whole(v, `${what}: next`)), picture, sha };
}

export const boxText = (b: readonly number[]): string => `[${b.join(', ')}]`;
const colorText = (c: readonly number[]): string => `(${c.join(', ')})`;
const noneText = (v: number | string | null): string => (v === null ? 'none' : String(v));
const brief = (list: readonly number[]): string => (list.length > 12 ? `${list.slice(0, 6).join(', ')}, … ${list.slice(-3).join(', ')} (${list.length} of them)` : `${list.join(', ') || 'nothing'}`);

export function listProblems(page: Page, want: { from: number; to: number; total: number; next: number | null }): string[] {
  const out: string[] = [];
  const wanted = Array.from({ length: want.to - want.from + 1 }, (_, i) => want.from + i);
  const listed = page.cells.map((c) => c.index);
  if (listed.length !== wanted.length || listed.some((index, i) => index !== wanted[i])) out.push(`drawn lists the indices ${brief(listed)}, not ${want.from} to ${want.to} in order`);
  if (page.total !== want.total) out.push(`cells is ${page.total}, not ${want.total}`);
  if (page.next !== want.next) out.push(`next is ${noneText(page.next)}, not ${noneText(want.next)}`);
  return out;
}

export function emptyProblems(page: Page, clear: readonly number[]): string[] {
  return page.cells.filter((c) => c.empty !== clear.includes(c.index)).map((c) => `index ${c.index}: empty is ${c.empty}, not ${!c.empty}`);
}

const overlap = (a: Box, b: Box): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
export function boxProblems(page: Page, side: number): string[] {
  const out: string[] = [];
  for (const c of page.cells) {
    const [x, y, w, h] = c.box;
    if (w !== side || h !== side) out.push(`index ${c.index}: its box is ${w} × ${h} px, not ${side} × ${side}`);
    if (x + w > page.picture.width || y + h > page.picture.height) out.push(`index ${c.index}: its box ${boxText(c.box)} leaves the snapshot of ${page.picture.width} × ${page.picture.height} px`);
  }
  page.cells.forEach((a, i) => {
    for (const b of page.cells.slice(i + 1)) if (overlap(a.box, b.box)) out.push(`index ${a.index}: its box ${boxText(a.box)} overlaps the box ${boxText(b.box)} of index ${b.index}`);
  });
  return out;
}

export function rowProblems(page: Page, perRow: number): string[] {
  const out: string[] = [];
  page.cells.forEach((c, i) => {
    const first = page.cells[i - (i % perRow)]!;
    const before = page.cells[i - 1];
    const above = page.cells[i - perRow];
    if (c.box[1] !== first.box[1]) out.push(`index ${c.index}: its box starts at y ${c.box[1]}, not at ${first.box[1]} with index ${first.index}, the first of its row of ${perRow}`);
    if (i % perRow !== 0 && before && c.box[0] < before.box[0] + before.box[2]) out.push(`index ${c.index}: its box starts at x ${c.box[0]}, not right of index ${before.index}'s`);
    if (above && c.box[1] < above.box[1] + above.box[3]) out.push(`index ${c.index}: its box starts at y ${c.box[1]}, not under index ${above.index}'s, ${perRow} before it`);
  });
  return out;
}

export function pixelAt(picture: Image, x: number, y: number): [number, number, number, number] {
  const o = (y * picture.width + x) * 4;
  return [picture.rgba[o]!, picture.rgba[o + 1]!, picture.rgba[o + 2]!, picture.rgba[o + 3]!];
}
export const centerOf = ([x, y, w, h]: Box): Pt => [x + Math.floor(w / 2), y + Math.floor(h / 2)];
export const shows = (pixel: readonly number[], color: Rgb, tolerance = 1): boolean => pixel[3] === 255 && color.every((v, i) => Math.abs(v - pixel[i]!) <= tolerance);

export type ColorName = (pixel: readonly number[]) => string | null;
export const UNNAMED = 'no color of the fixture';
export interface Held { name: string; px: number; first: Pt }
export function heldIn(picture: Image, [x0, y0, w, h]: Box, nameOf: ColorName): Held[] {
  const held = new Map<string, Held>();
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const name = nameOf(pixelAt(picture, x, y)) ?? UNNAMED;
    const entry = held.get(name);
    if (entry) entry.px += 1; else held.set(name, { name, px: 1, first: [x, y] });
  }
  return [...held.values()];
}
export const colorsHeld = (held: Held[]): Held[] => held.filter((h) => h.name !== UNNAMED);

export function aloneProblems(page: Page, nameOf: ColorName, own: (index: number) => string | null): string[] {
  const out: string[] = [];
  for (const c of page.cells) {
    const [x, y, w, h] = c.box;
    if (x + w > page.picture.width || y + h > page.picture.height) { out.push(`index ${c.index}: its box ${boxText(c.box)} leaves the snapshot`); continue; }
    const held = heldIn(page.picture, c.box, nameOf);
    const mine = own(c.index);
    const wrong = mine === null ? colorsHeld(held).length > 0 : held.length !== 1 || held[0]!.name !== mine;
    if (!wrong) continue;
    const said = held.map((entry) => `${entry.name} on ${entry.px} px${entry.name === UNNAMED ? `, first ${colorText(pixelAt(page.picture, entry.first[0], entry.first[1]))} at (${entry.first.join(', ')})` : ''}`).join(' and ');
    const kinds = colorsHeld(held).length;
    out.push(`index ${c.index}: its box holds ${kinds > 1 ? `${kinds} colors, ` : ''}${said}, not ${mine === null ? 'a clear cell with no color of the fixture' : `${mine} alone`}`);
  }
  return out;
}

export function agreementProblems(page: Page, plain: Image, centers: readonly Pt[]): string[] {
  const out: string[] = [];
  centers.forEach((center, k) => {
    const cell = page.cells.find((c) => c.index === k);
    if (!cell) { out.push(`index ${k}: drawn holds no box for it`); return; }
    const [bx, by] = centerOf(cell.box);
    if (bx >= page.picture.width || by >= page.picture.height) { out.push(`index ${k}: its box ${boxText(cell.box)} leaves the snapshot`); return; }
    const [row, box] = [pixelAt(plain, center[0], center[1]), pixelAt(page.picture, bx, by)];
    if (!row.every((v, i) => Math.abs(v - box[i]!) <= 1)) out.push(`index ${k}: the row with tile: ${k} shows ${colorText(row)} at its center and box ${k} shows ${colorText(box)} at its center`);
  });
  return out;
}

export function refusalProblems(reply: JsonObject): string[] {
  const out: string[] = [];
  if (reply['outcome'] !== 'refused') out.push(`its outcome is ${show(reply['outcome'])}, not refused`);
  if (Array.isArray(reply['snapshots']) && reply['snapshots'].length) out.push('it returns a snapshot');
  if (Array.isArray(reply['drawn']) && reply['drawn'].length) out.push('it lists cells in drawn');
  return out;
}
export const namesItem = (reply: JsonObject, item: string): boolean => names(namedIn(reply), item);

export function firstNames(failures: readonly string[], index: number, what: string): void {
  expect(failures.length, `${what}: the criterion's check fails the planted mode`).toBeGreaterThan(0);
  expect(failures[0]!.startsWith(`index ${index}:`), `${what}: the first failure names index ${index}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}
