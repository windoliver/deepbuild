import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { allEvents, answered, isObject, outputOf, type Ev } from '../125/jobs/helpers.ts';
import {
  REPO, TIMEOUT, drawArgs, drawingWorld, evidencePngs, job, png, sha256, shaOf, show, statusOf, stored, unpng, type Image, type Json, type Outcome, type World,
} from '../2373/pixel/helpers.ts';
import { CELL, CLEAR, PALETTE, artOf, at, hexOf, imageOf, intOf, resultOf, type Art, type Cell, type Edit } from './fixtures.ts';

export { REPO, TIMEOUT, job, png, sha256, shaOf, show, statusOf, stored, unpng };
export type { Image, Json, Outcome, World };

export const AC = {
  1: 'AC1 #2427.13962cf6', 2: 'AC2 #2427.73d35312', 3: 'AC3 #2427.73a016ce', 4: 'AC4 #2427.f45f3258',
  5: 'AC5 #2427.3c5701b8', 6: 'AC6 #2427.e9ad497f', 7: 'AC7 #2427.61581a4a',
} as const;
export const PLANTS = {
  wholeResult: 'edit-stores-whole-result', takesLost: 'edit-takes-lost-result', everyChange: 'edit-takes-every-change',
  takesWide: 'edit-takes-wide-region', sevenAndAHalf: 'edit-enlarges-by-7.5', wholeFigure: 'edit-asks-whole-figure',
} as const;
const LINUX_IMAGE = 'deepbuild-headless:0215a844b59b';
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export interface Ran { w: World; r: Outcome; source: { sha: string; bytes: Buffer; art: Art }; result: Buffer; e: Edit; before: Set<string>; failures: string[] }
interface Asked { region?: [number, number, number, number]; change?: string }

const SOURCE_PROMPT = 'a figure in grey plate, front view, pixel art';
const EDIT_PROMPT = 'the same figure with one change';

function deliver(w: World, byPrompt: Record<string, Buffer>): void {
  w.provider.script = (_stage, body) => ({ files: { frame_0: byPrompt[String(body['prompt'] ?? '')] ?? Buffer.alloc(0) } });
}

export const editArgs = (prompt: string, of: string, size: [number, number], room: number[], asked: Asked = {}): Json => ({
  op: 'run', kind: 'drawing', tool: 'gen-hosted@1.0.0', inputs: [{ name: 'reference', sha256: of }],
  params: JSON.stringify({
    prompt, frames: 1, size, pixel: { cell: CELL, palette: PALETTE },
    edit: { of, frame: 0, change: asked.change ?? 'raise the sword in the right hand', room, ...(asked.region && { region: asked.region }) },
  }),
});

async function madeSource(w: World, art: Art): Promise<Ran['source'] | string> {
  const r = await job(w, drawArgs(SOURCE_PROMPT, [art.w, art.h], CELL, PALETTE));
  const sha = shaOf(r, 'frame.0');
  const bytes = stored(w, sha);
  if (statusOf(r) !== 'done' || !bytes) return `the plain pixel drawing that makes the source isn't done with a stored frame.0: ${r.text.slice(0, 1200)}`;
  const made = artOf(unpng(bytes));
  const off = made.cells.findIndex((c, i) => c !== art.cells[i]);
  if (made.w !== art.w || made.h !== art.h || off >= 0) return `the plain pixel drawing stored a source other than the fixture's: first at cell ${off}`;
  return { sha, bytes, art: made };
}

export async function ranEdit(e: Edit, o: { plant?: string | undefined; asked?: Asked } = {}): Promise<Ran> {
  const w = await drawingWorld(o.plant);
  const result = png(resultOf(e));
  deliver(w, { [SOURCE_PROMPT]: png(imageOf(e.source)), [EDIT_PROMPT]: result });
  const source = await madeSource(w, e.source);
  if (typeof source === 'string') return { w, r: { isError: true, value: {}, text: source }, source: { sha: '', bytes: Buffer.alloc(0), art: e.source }, result, e, before: new Set(), failures: [source] };
  const before = evidencePngs(w);
  const r = await job(w, editArgs(EDIT_PROMPT, source.sha, [e.stored.w, e.stored.h], e.room, o.asked));
  return { w, r, source, result, e, before, failures: [] };
}

export const editMade = (r: Outcome): Json => {
  const made = outputOf(r, 'frame.0')?.['made_by'];
  return isObject(made) && isObject(made['edit']) ? made['edit'] as Json : {};
};

const rgbaAt = (img: Image, x: number, y: number): number[] => (x < img.width && y < img.height ? [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)] : [0, 0, 0, 0]);
const shown = (p: number[]): string => (p[3] === 0 ? `transparent (${p.join(', ')})` : `${hexOf((p[0]! << 16) | (p[1]! << 8) | p[2]!)} alpha ${p[3]}`);

export function storedFrame(ran: Ran): { frame: Image | null; failures: string[] } {
  const { w, r, e } = ran;
  if (statusOf(r) !== 'done') return { frame: null, failures: [`the edit isn't done: ${r.text.slice(0, 1500)}`] };
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) return { frame: null, failures: [`the edit's frame.0 isn't in the evidence store: ${show(r.value['outputs'], 800)}`] };
  const frame = unpng(bytes);
  if (frame.width !== e.stored.w || frame.height !== e.stored.h) return { frame, failures: [`the stored frame is ${frame.width} × ${frame.height}, not the ${e.stored.w} × ${e.stored.h} of the room's canvas rounded up to ${CELL} px cells`] };
  return { frame, failures: [] };
}

export function outsideDiffers(ran: Ran, frame: Image, region: Cell[]): { count: number; first: string; cells: Set<string> } {
  const source = unpng(ran.source.bytes);
  const [l, t] = ran.e.room;
  const inside = new Set(region.map(([x, y]) => `${x},${y}`));
  const cells = new Set<string>();
  let first = '';
  for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
    if (inside.has(`${x},${y}`)) continue;
    const [sx, sy] = [x - l, y - t];
    const inSource = sx >= 0 && sy >= 0 && sx < source.width && sy < source.height;
    const own = inSource ? rgbaAt(source, sx, sy) : [0, 0, 0, 0];
    const got = rgbaAt(frame, x, y);
    if (inSource ? got.every((v, i) => v === own[i]) : got[3] === 0) continue;
    cells.add(`${x},${y}`);
    first ||= `(${x}, ${y}): the stored frame has ${shown(got)}, the source ${shown(own)}`;
  }
  return { count: cells.size, first, cells };
}

export function takenAsDrawn(ran: Ran, frame: Image, region: Cell[]): string[] {
  const wrong = region.filter(([x, y]) => {
    const want = at(ran.e.drawn, x, y);
    const got = rgbaAt(frame, x, y);
    return want === CLEAR ? got[3] !== 0 : got[3] !== 255 || ((got[0]! << 16) | (got[1]! << 8) | got[2]!) !== want;
  });
  return wrong.length ? [`${wrong.length} of the ${region.length} cells of the change aren't the result's, first (${wrong[0]!.join(', ')}): the stored frame has ${shown(rgbaAt(frame, ...wrong[0]!))}, the result ${hexOf(at(ran.e.drawn, ...wrong[0]!))}`] : [];
}

export function refusal(ran: Ran, code: string, share: RegExp): string[] {
  const { w, r, before } = ran;
  if (ran.failures.length) return ran.failures;
  const out: string[] = [];
  const reason = String(r.value['reason'] ?? '');
  if (statusOf(r) !== 'refused') out.push(`the edit isn't refused: it ended ${statusOf(r) || 'with no status'}: ${r.text.slice(0, 1200)}`);
  else {
    if (!reason.startsWith(code)) out.push(`the refusal's reason doesn't start with ${code}: ${reason.slice(0, 800)}`);
    if (!share.test(reason)) out.push(`the refusal's reason doesn't name the share ${share.source}: ${reason.slice(0, 800)}`);
  }
  const frame = shaOf(r, 'frame.0');
  if (frame && stored(w, frame)) out.push(`the run stores frame.0 ${frame}: ${show(r.value['outputs'], 600)}`);
  const asked = requestSent(w);
  const added = [...evidencePngs(w)].filter((s) => !before.has(s) && s !== (asked ? sha256(asked.image) : ''));
  if (added.length) out.push(`the run keeps PNG assets other than the request picture: ${added.join(', ')}`);
  return out;
}

export function requestSent(w: World): { image: Buffer; key: string; body: Json } | null {
  const s = [...w.provider.submits].reverse().find((x) => x.stage === 'draw' && isObject(x.body['edit']));
  if (!s) return null;
  const edit = s.body['edit'] as Json;
  return { image: Buffer.from(String(edit['image'] ?? ''), 'base64'), key: String(s.body['key'] ?? ''), body: s.body };
}

export function unevenBlocks(picture: Image, source: Art, room: number[], key: string): string[] {
  const [l, t, r, b] = room as [number, number, number, number];
  const [cols, rows] = [l + source.w + r, t + source.h + b];
  const span = (cells: number, size: number): [number, number][] => {
    const out: [number, number][] = Array.from({ length: cells }, () => [Infinity, -1]);
    for (let p = 0; p < size; p++) {
      const c = Math.floor((p * cells) / size);
      out[c]![0] = Math.min(out[c]![0], p);
      out[c]![1] = Math.max(out[c]![1], p);
    }
    return out;
  };
  const xs = span(cols, picture.width);
  const ys = span(rows, picture.height);
  const k = picture.width / cols;
  const whole = Number.isInteger(k) && k >= 1 && picture.height === rows * k;
  const flat = intOf(key);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const [[x0, x1], [y0, y1]] = [xs[cx]!, ys[cy]!];
    const [bw, bh] = [x1 - x0 + 1, y1 - y0 + 1];
    if (!whole || bw !== k || bh !== k) return [`the request picture is ${picture.width} × ${picture.height} px for ${cols} × ${rows} cells, ${(picture.width / cols).toFixed(3)} × ${(picture.height / rows).toFixed(3)} px a cell: the first uneven block is cell (${cx}, ${cy}), ${bw} × ${bh} px at (${x0}, ${y0})`];
    const own = at(source, cx - l, cy - t);
    const want = own === CLEAR ? flat : own;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = rgbaAt(picture, x, y);
      if (p[3] !== 255 || ((p[0]! << 16) | (p[1]! << 8) | p[2]!) !== want) {
        return [`the first uneven block is cell (${cx}, ${cy}): its pixel (${x}, ${y}) is ${shown(p)}, where the block of ${k} × ${k} px is ${hexOf(want)} alpha 255 (${own === CLEAR ? 'the key' : "the source cell's color"})`];
      }
    }
  }
  return [];
}

export function keyFailures(sent: { key: string }, source: Art): string[] {
  const held = new Set(source.cells);
  const key = sent.key.toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(key)) return [`the request names no key color as #rrggbb: ${show(sent.key)}`];
  return held.has(intOf(key)) ? [`the key ${key} is a color the source holds`] : [];
}

interface Pick { ask: Ev | undefined; pictures: Json[]; failures: string[] }
export async function pickOf(ran: Ran): Promise<Pick> {
  const { w, r } = ran;
  const id = String(r.value['pick'] ?? '');
  const ask = (await allEvents(w.hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === id);
  if (!ask) return { ask, pictures: [], failures: [`the done edit's pick ${id || '(none)'} is no ask in the record: ${r.text.slice(0, 800)}`] };
  let pictures: Json[] = [];
  try { pictures = (JSON.parse(String(stored(w, String(ask.data['pinned_to']?.['ref'] ?? '')) ?? '')) as Json)['pictures'] as Json[]; } catch { pictures = []; }
  const failures: string[] = [];
  if (ask.data['kind'] !== 'taste' || ask.data['pinned_to']?.['kind'] !== 'evidence') failures.push(`the pick ${id} is no taste ask pinned to evidence: ${show(ask.data, 800)}`);
  const names = (Array.isArray(pictures) ? pictures : []).map((p) => `${p['name']}:${p['sha256']}`);
  const want = [`region:${shaOf(r, 'region')}`, `source:${ran.source.sha}`];
  if (names.join(' ') !== want.join(' ')) failures.push(`the pick's pictures are ${show(pictures)}, not the region (${shaOf(r, 'region') || 'no region output'}) then the source (${ran.source.sha})`);
  const options = ((ask.data['options'] ?? []) as Json[]).map((o) => String(o['id']));
  if (!options.includes('take') || !options.includes('redo')) failures.push(`the pick's options are ${show(options)}, not take and redo`);
  return { ask, pictures, failures };
}

export async function asksAbout(w: World, shas: string[]): Promise<Ev[]> {
  const out: Ev[] = [];
  for (const e of await allEvents(w.hub)) {
    if (e.kind !== 'ask.created') continue;
    const ref = String(e.data['pinned_to']?.['ref'] ?? '');
    const text = JSON.stringify(e.data) + (stored(w, ref)?.toString('utf8') ?? '');
    if (shas.some((s) => s && text.includes(s))) out.push(e);
  }
  return out;
}

export { answered };

export async function hostEdit(source: Buffer, result: Buffer, opts: Json): Promise<Json> {
  const { editOf } = await import(pathToFileURL(join(REPO, 'packages', 'jobs', 'meshgen', 'tool', 'sprite-edit.mjs')).href) as { editOf: (s: Buffer, r: Buffer, o: Json) => Json | Promise<Json> };
  const out = await editOf(source, result, opts);
  return { ...out, bytes: out['bytes'] ? Buffer.from(out['bytes'] as Uint8Array).toString('base64') : null, arch: process.arch, platform: process.platform };
}

const LINUX_RUN = [
  "const [m, s, r, o] = process.argv.slice(1); const fs = require('node:fs');",
  'import(m).then(async ({ editOf }) => { const out = await editOf(fs.readFileSync(s), fs.readFileSync(r), JSON.parse(o));',
  "process.stdout.write(JSON.stringify({ ...out, bytes: out.bytes ? Buffer.from(out.bytes).toString('base64') : null, arch: process.arch, platform: process.platform })); });",
].join(' ');

export function linuxEdit(source: Buffer, result: Buffer, opts: Json): { ran: Json } | { absent: string } | { failed: string } {
  const info = spawnSync('docker', ['image', 'inspect', '--format', '{{.Architecture}}', LINUX_IMAGE], { encoding: 'utf8', timeout: 60_000 });
  if (info.error || info.status !== 0 || info.stdout.trim() !== 'amd64') return { absent: `Docker or its linux/amd64 image ${LINUX_IMAGE} isn't here (${(info.error?.message ?? info.stderr).trim().slice(0, 300)})` };
  const dir = join(REPO, 'target', 'x86-2427');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'source.png'), source);
  writeFileSync(join(dir, 'result.png'), result);
  const ran = spawnSync('docker', [
    'run', '--rm', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none', '-v', `${REPO}:/repo:ro`, LINUX_IMAGE,
    'node', '-e', LINUX_RUN, '/repo/packages/jobs/meshgen/tool/sprite-edit.mjs', '/repo/target/x86-2427/source.png', '/repo/target/x86-2427/result.png', JSON.stringify(opts),
  ], { encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  if (ran.status !== 0) return { failed: `editOf in ${LINUX_IMAGE} (linux/amd64) exited ${ran.status}: ${(ran.stderr || ran.error?.message || '').slice(-1500)}` };
  try { return { ran: JSON.parse(ran.stdout) as Json }; } catch { return { failed: `editOf in ${LINUX_IMAGE} printed no JSON: ${ran.stdout.slice(0, 600)}` }; }
}

export function eightTimes(cells: Art, region: number[] | undefined, offset: [number, number] = [0, 0]): Buffer {
  const img = imageOf(cells, 8);
  if (region && region.length === 4) {
    const [rx, ry, rw, rh] = region as [number, number, number, number];
    const [x0, y0, x1, y1] = [(rx - offset[0]) * 8, (ry - offset[1]) * 8, (rx - offset[0] + rw) * 8 - 1, (ry - offset[1] + rh) * 8 - 1];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      if (x - x0 < 2 || x1 - x < 2 || y - y0 < 2 || y1 - y < 2) img.rgba.set([255, 212, 0, 255], (y * img.width + x) * 4);
    }
  }
  return png(img);
}

export function cellsOfPicture(picture: Image, cols: number, rows: number): Art {
  const a: Art = { w: cols, h: rows, cells: new Int32Array(cols * rows) };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const p = rgbaAt(picture, Math.floor(((x + 0.5) * picture.width) / cols), Math.floor(((y + 0.5) * picture.height) / rows));
    a.cells[y * cols + x] = p[3]! < 128 ? CLEAR : (p[0]! << 16) | (p[1]! << 8) | p[2]!;
  }
  return a;
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.some((f) => pattern.test(f)), `${what}: a failure matches ${pattern}; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toBe(true);
}
