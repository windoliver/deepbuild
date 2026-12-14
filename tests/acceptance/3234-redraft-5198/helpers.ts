import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { childEnv, own, tempDir } from '../16/helpers.ts';
import { driveBin } from '../1101/helpers.ts';
import { flat, type SNode } from '../1461/helpers.ts';
import { Replica as Client } from '../1808/helpers.ts';
import {
  ACCEPT, ARM_AFTER_MS, BACK, blocked, drawnIn as treeDrawnIn, isArmed, look, optionOf, REPO, said, wordsOf,
  type Line, type Picture, type Replica, type Snapshot, type World,
} from '../3234/helpers.ts';

export { askOf, cleanup, leftOf, makeWorld, MIN, named, press, sent, waitFor, WINDOW } from '../3234/helpers.ts';
export { ACCEPT, ARM_AFTER_MS, isArmed, look, optionOf, said, wordsOf, type Picture, type Replica, type Snapshot, type World };

export const ID = {
  column: '#5198.38a4112c',
  planted: '#5198.5cce1672',
  suites: '#5198.f64a5b3c',
  fold: '#3234.3085aabe',
  whole: '#5148.7a4fb237',
  edge: '#5148.de4526fe',
  fixedLane: '#5148.2d7bfc46',
} as const;

export const PLANT = {
  armsAtPresentation: 'arms-at-presentation',
  fixedLane: 'ask-page-fixed-lane',
  zeroColumnArms: 'zero-column-arms',
} as const;

export const OPENING = { width: 960, height: 640 } as const;
export const REFERENCE = { width: 1512, height: 982 } as const;
const SETTLE_MS = 3000;
const STEP_MS = 100;
const EDGE_PX = 1;
const INK_SLACK = 8;

export interface Image { width: number; height: number; rgba: Uint8Array }

function unfilter(raw: Buffer, width: number, height: number, bpp: number): Uint8Array {
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)]!;
    if (type > 4) blocked(`a PNG line uses filter ${type}, which PNG doesn't define`);
    const line = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[row + x - bpp]! : 0;
      const b = y > 0 ? out[row - stride + x]! : 0;
      let predicted = 0;
      if (type === 1) predicted = a;
      else if (type === 2) predicted = b;
      else if (type === 3) predicted = (a + b) >> 1;
      else if (type === 4) {
        const c = x >= bpp && y > 0 ? out[row - stride + x - bpp]! : 0;
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[row + x] = (raw[line + x]! + predicted) & 255;
    }
  }
  return out;
}

export function decodePng(file: Buffer, what: string): Image {
  let width = 0;
  let height = 0;
  let depth = 0;
  let colour = 0;
  let interlace = 0;
  const data: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') [width, height, depth, colour, interlace] = [body.readUInt32BE(0), body.readUInt32BE(4), body[8]!, body[9]!, body[12]!];
    if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  if (depth !== 8 || interlace !== 0 || (colour !== 6 && colour !== 2)) blocked(`${what} is a PNG this suite doesn't read: depth ${depth}, colour type ${colour}, interlace ${interlace}`);
  const bpp = colour === 6 ? 4 : 3;
  const pixels = unfilter(inflateSync(Buffer.concat(data)), width, height, bpp);
  if (bpp === 4) return { width, height, rgba: pixels };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([pixels[i * 3]!, pixels[i * 3 + 1]!, pixels[i * 3 + 2]!, 255], i * 4);
  return { width, height, rgba };
}

const stored = new Map<string, Image>();
export function pixelsOf(w: World, sha: string): Image {
  let image = stored.get(sha);
  if (!image) {
    image = decodePng(readFileSync(join(w.home, '.deepbuild', 'evidence', sha.slice(0, 2), sha.slice(2))), `the picture ${sha} in the hub's evidence store`);
    stored.set(sha, image);
  }
  return image;
}

export interface Frame { s: Snapshot; image: Image; hub: Line[]; t: number }

export async function frameOf(r: Replica): Promise<Frame> {
  const x = await look(r);
  const shot = await r.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
  const image = decodePng(readFileSync(String(shot.path)), `the window's screenshot ${String(shot.path)}`);
  const device = [x.s.window.size[0]! * x.s.window.scale, x.s.window.size[1]! * x.s.window.scale];
  if (image.width !== device[0] || image.height !== device[1]) blocked(`the screenshot is ${image.width}x${image.height} px, not the window's ${device.join('x')} px`);
  return { ...x, image };
}

export interface Drawn { whole: boolean; scale: number; bounds: number[]; shows: string }
export type Judge = (f: Frame) => Map<string, Drawn>;

const windowBox = (s: Snapshot): number[] => [0, 0, s.window.size[0]! * s.window.scale, s.window.size[1]! * s.window.scale];
const inside = (b: number[], box: number[]): boolean => b[2]! > 0 && b[3]! > 0 && b[0]! >= box[0]! - 1 && b[1]! >= box[1]! - 1 && b[0]! + b[2]! <= box[0]! + box[2]! + 1 && b[1]! + b[3]! <= box[1]! + box[3]! + 1;
const better = (d: Drawn, had: Drawn | undefined): boolean => !had || (d.whole && (!had.whole || d.scale > had.scale)) || (!had.whole && !d.whole && d.scale > had.scale);

function showsPicture(frame: Image, b: number[], picture: Image): { showing: number; of: number } {
  const [bx, by, bw, bh] = b as [number, number, number, number];
  let showing = 0;
  let of = 0;
  for (let y = Math.max(0, by + EDGE_PX); y < Math.min(frame.height, by + bh - EDGE_PX); y++) {
    const v = Math.floor(((y + 0.5 - by) * picture.height) / bh - 0.5);
    const [v0, v1] = [Math.max(0, v - 1), Math.min(picture.height - 1, v + 2)];
    for (let x = Math.max(0, bx + EDGE_PX); x < Math.min(frame.width, bx + bw - EDGE_PX); x++) {
      const u = Math.floor(((x + 0.5 - bx) * picture.width) / bw - 0.5);
      const [u0, u1] = [Math.max(0, u - 1), Math.min(picture.width - 1, u + 2)];
      const at = (y * frame.width + x) * 4;
      let fits = true;
      for (let c = 0; c < 3 && fits; c++) {
        let lo = 255;
        let hi = 0;
        for (let j = v0; j <= v1; j++) for (let i = u0; i <= u1; i++) { const p = picture.rgba[(j * picture.width + i) * 4 + c]!; if (p < lo) lo = p; if (p > hi) hi = p; }
        const got = frame.rgba[at + c]!;
        fits = got >= lo - INK_SLACK && got <= hi + INK_SLACK;
      }
      of++;
      if (fits) showing++;
    }
  }
  return { showing, of };
}

export function drawnIn(f: Frame, pictures: readonly Picture[], pixels: (sha: string) => Image): Map<string, Drawn> {
  const out = new Map<string, Drawn>();
  const box = windowBox(f.s);
  for (const n of flat(f.s.tree)) {
    const sha = typeof n.id === 'string' && n.id.startsWith('picture:') ? n.id.slice('picture:'.length) : undefined;
    const p = sha ? pictures.find((x) => x.sha === sha) : undefined;
    if (!p) continue;
    const scale = n.bounds[2]! / p.size[0];
    const { showing, of } = inside(n.bounds, box) ? showsPicture(f.image, n.bounds, pixels(p.sha)) : { showing: 0, of: 0 };
    const d: Drawn = { whole: of > 0 && showing === of, scale, bounds: n.bounds, shows: of ? `${showing} of ${of} pixels inside its bounds show it` : 'its bounds lie outside the window' };
    if (better(d, out.get(p.sha))) out.set(p.sha, d);
  }
  return out;
}

export const pixelJudge = (w: World, pictures: readonly Picture[]): Judge => (f) => drawnIn(f, pictures, (sha) => pixelsOf(w, sha));
export const firstDraftJudge = (pictures: readonly Picture[]): Judge => (f) =>
  new Map([...treeDrawnIn(f.s, pictures).entries()].map(([sha, d]) => [sha, { ...d, shows: 'read from the tree alone' }]));

export class Trace {
  readonly samples: { t: number; drawn: Map<string, Drawn> }[] = [];
  constructor(readonly pictures: readonly Picture[], private readonly judge: Judge) {}
  add(f: Frame): Map<string, Drawn> {
    const drawn = this.judge(f);
    this.samples.push({ t: f.t, drawn });
    return drawn;
  }
  private whole(i: number, sha: string, half = false): boolean {
    const d = this.samples[i]?.drawn.get(sha);
    return !!d && d.whole && (!half || d.scale >= 0.5);
  }
  shown(sha: string, upTo = this.samples.length - 1): boolean {
    let from: number | undefined;
    for (const [i, x] of this.samples.slice(0, upTo + 1).entries()) {
      if (!this.whole(i, sha, true)) { from = undefined; continue; }
      from ??= x.t;
      if (x.t - from >= ARM_AFTER_MS) return true;
    }
    return false;
  }
  never(sha: string): boolean { return this.samples.every((_, i) => !this.whole(i, sha)); }
  neverHalf(sha: string, upTo = this.samples.length - 1): boolean { return this.samples.slice(0, upTo + 1).every((_, i) => !this.whole(i, sha, true)); }
  scale(sha: string): number { return Math.max(0, ...this.samples.map((x) => (x.drawn.get(sha)?.whole ? x.drawn.get(sha)!.scale : 0))); }
  last(sha: string): Drawn | undefined { return this.samples.at(-1)?.drawn.get(sha); }
}

export async function replicaAt(w: World, size: { width: number; height: number }, plant?: string): Promise<Replica> {
  if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
  const bin = await driveBin(plant !== undefined);
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  const confirm = join(dir, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(bin, ['--out', out], { cwd: REPO, env: childEnv(w.home, { DEEP_HUB_PLANT: plant, DEEP_APP_TEST_CONFIRM: confirm }), stdio: ['pipe', 'pipe', 'pipe'] });
  own(child.pid);
  const r = new (Client as unknown as new (c: ChildProcess) => Replica)(child);
  const ready = await (r as unknown as { next(ms: number): Promise<Line> }).next(600_000);
  if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)}`);
  await r.launch({ from: 'record_copy', size: [size.width, size.height] });
  return r;
}

export async function openAsk(r: Replica, handle: string, size: { width: number; height: number }): Promise<Frame> {
  await r.open(`ask/${handle.slice('ask:'.length)}`);
  let f = await frameOf(r);
  for (let waited = 0; waited < 3000 && !flat(f.s.tree).some((n) => typeof n.id === 'string' && n.id.startsWith('picture:')); waited += STEP_MS) {
    await r.wait(STEP_MS);
    f = await frameOf(r);
  }
  if (f.s.window.size[0] !== size.width || f.s.window.size[1] !== size.height) blocked(`the replica opened at ${f.s.window.size.join('x')} pt, not ${size.width}x${size.height}`);
  return f;
}

export function pictureNodes(s: Snapshot, pictures: readonly Picture[]): [string, SNode][] {
  return flat(s.tree).flatMap((n): [string, SNode][] => {
    const sha = typeof n.id === 'string' && n.id.startsWith('picture:') ? n.id.slice('picture:'.length) : undefined;
    return sha && pictures.some((p) => p.sha === sha) ? [[sha, n]] : [];
  });
}

const STEP_PT = 100;
export async function scrollPictures(r: Replica, trace: Trace, add: (f: Frame) => void, done: () => boolean): Promise<Snapshot> {
  let { s } = await look(r);
  let before = '';
  for (let turn = 0; turn < 80 && !done(); turn++) {
    const nodes = pictureNodes(s, trace.pictures);
    const key = nodes.map(([sha, n]) => `${sha}@${n.bounds[1]}`).join(' ');
    if (!nodes.length || key === before) break;
    before = key;
    const middle = (s.window.size[1]! * s.window.scale) / 2;
    const away = (n: SNode): number => Math.abs(n.bounds[1]! + n.bounds[3]! / 2 - middle);
    const [sha] = nodes.sort((a, b) => away(a[1]) - away(b[1]))[0]!;
    await r.scroll({ id: `picture:${sha}` }, STEP_PT);
    let f = await frameOf(r);
    add(f);
    if ([...trace.samples.at(-1)!.drawn.entries()].some(([p, d]) => d.whole && d.scale >= 0.5 && !trace.shown(p))) {
      await r.wait(ARM_AFTER_MS + 200);
      f = await frameOf(r);
      add(f);
    }
    s = f.s;
  }
  return s;
}

export function armedEarly(trace: Trace, armedAt: number | undefined, card: string): string[] {
  if (armedAt === undefined) return [];
  const never = trace.pictures.filter((p) => trace.neverHalf(p.sha, armedAt)).map((p) => p.sha);
  return never.length ? [`${card}'s accepting option armed with pictures not shown: ${never.join(', ')}`] : [];
}

export function zeroWideAround(s: Snapshot, sha: string): SNode | undefined {
  const path = (n: SNode, above: SNode[]): SNode[] | undefined => {
    if (n.id === `picture:${sha}`) return above;
    for (const c of n.children ?? []) { const found = path(c, [...above, n]); if (found) return found; }
    return undefined;
  };
  return path(s.tree, [])?.find((n) => n.bounds[2]! < s.window.scale && n.bounds[3]! > 0);
}

const rightEdgeOf = (n: SNode): number => n.bounds[0]! + n.bounds[2]!;
function partsOf(s: Snapshot): [string, SNode[]][] {
  const all = flat(s.tree);
  return [
    ['the lane (node lane)', all.filter((n) => n.id === 'lane')],
    [`the card's option ${ACCEPT} (node card-option:${ACCEPT})`, all.filter((n) => n.id === `card-option:${ACCEPT}`)],
    [`the card's option ${BACK} (node card-option:${BACK})`, all.filter((n) => n.id === `card-option:${BACK}`)],
    ['the box (node box)', all.filter((n) => n.id === 'box')],
  ];
}
function pastRightEdge(s: Snapshot): [string, string][] {
  const edge = s.window.size[0]! * s.window.scale;
  const out: [string, string][] = [];
  for (const [what, nodes] of partsOf(s)) {
    for (const n of nodes) {
      const over = rightEdgeOf(n) - edge;
      if (over > 1) out.push([what, `${what} ends at ${rightEdgeOf(n) / s.window.scale} pt, ${over / s.window.scale} pt past the window's right edge at ${s.window.size[0]} pt`]);
    }
  }
  return out;
}

export interface ColumnRun {
  card: string;
  sha: string;
  pixels: Trace;
  tree: Trace;
  armedAt: number | undefined;
  zeroWide: { i: number; node: SNode }[];
  last: Frame;
  edge: string[];
}

export async function columnRun(w: World, ask: { handle: string; question: string; pictures: Picture[] }, size: { width: number; height: number }, plant?: string): Promise<ColumnRun> {
  const p = ask.pictures[0]!;
  const card = `the card for ${ask.handle} ("${ask.question}") at ${size.width}x${size.height}${plant ? ` with ${plant}` : ''}`;
  const pixels = new Trace(ask.pictures, pixelJudge(w, ask.pictures));
  const tree = new Trace(ask.pictures, firstDraftJudge(ask.pictures));
  const edge = new Map<string, string>();
  const zeroWide: { i: number; node: SNode }[] = [];
  let armedAt: number | undefined;
  const r = await replicaAt(w, size, plant);
  try {
    let f = await openAsk(r, ask.handle, size);
    for (let waited = 0; ; waited += STEP_MS) {
      pixels.add(f);
      tree.add(f);
      const column = zeroWideAround(f.s, p.sha);
      if (column) zeroWide.push({ i: pixels.samples.length - 1, node: column });
      for (const [what, failure] of pastRightEdge(f.s)) if (!edge.has(what)) edge.set(what, failure);
      if (armedAt === undefined && isArmed(optionOf(f.s, ACCEPT))) armedAt = pixels.samples.length - 1;
      if (waited >= SETTLE_MS || (pixels.shown(p.sha) && armedAt !== undefined)) break;
      await r.wait(STEP_MS);
      f = await frameOf(r);
    }
    const missing = partsOf(f.s).filter(([, nodes]) => !nodes.length).map(([what]) => `the page draws no ${what}`);
    return { card, sha: p.sha, pixels, tree, armedAt, zeroWide, last: f, edge: [...missing, ...edge.values()] };
  } finally {
    await r.stop();
  }
}

export function wholeFailures(run: ColumnRun): string[] {
  const { card, sha, pixels, last } = run;
  const option = optionOf(last.s, ACCEPT);
  const reads = `its accepting option reads ${said(option?.value ?? null)} "${wordsOf(last.s, option).replaceAll('\n', ' ')}"`;
  const out: string[] = [];
  if (pixels.never(sha)) out.push(`${card} never draws its picture ${sha} whole inside the window in ${SETTLE_MS} ms: ${pixels.last(sha)?.shows ?? 'no node picture:<sha256>'}; ${reads}`);
  else if (!pixels.shown(sha)) out.push(`${card} draws its picture ${sha} whole only at scale ${pixels.scale(sha).toFixed(3)}, never at half its size or more for ${ARM_AFTER_MS} ms; ${reads}`);
  if (!option) out.push(`${card} draws no accepting option (card-option:${ACCEPT})`);
  else if (run.armedAt === undefined) out.push(`${card}'s accepting option never armed in ${SETTLE_MS} ms with its picture ${sha}; ${reads}`);
  return out;
}

export function columnReadings(run: ColumnRun, trace: Trace): string[] {
  return run.zeroWide
    .map(({ i, node }) => ({ t: trace.samples[i]!.t, node, d: trace.samples[i]!.drawn.get(run.sha) }))
    .filter(({ d }) => d?.whole)
    .map(({ t, node, d }) => `at ${t.toFixed(0)} ms the judge reads ${run.sha} drawn whole at scale ${d!.scale.toFixed(3)} (${d!.shows}) inside ${String(node.id ?? node.role)}, ${node.bounds[2]! / run.last.s.window.scale} pt wide`);
}
