import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { BLENDS, codesAt, compose, type Blend, type Node, type Rgba } from './compose.ts';
import { aseprite, layersAt, type Probe, type Sprite } from './fixtures.ts';

export type Json = { [key: string]: any };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SPRITES_TOOL = join(REPO, 'packages', 'jobs', 'import', 'sprites', 'sprites.mjs');
export const PLANT_ENV = 'DEEP_2378_PLANT';
export const TIMEOUT = 600_000;

export type Plant = 'merges_hidden' | 'multiply_as_normal' | 'fragment_top_to_bottom' | 'writes_linked_apart' | 'index_drawn_above' | 'background_index_cleared' | 'group_opacity_always' | 'layer_opacity_always' | 'drops_tile_layer_silently';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const shown = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function envWithPlant(plant?: Plant): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  return env;
}

export interface Ran { what: string; outputs: Record<string, Buffer>; refused: string | null }
export type Layers = 'merge' | 'each';

export function runImport(s: Sprite, layers: Layers, plant?: Plant): Ran {
  const what = `the sprite import of ${s.name}.aseprite with layers: ${layers}${plant ? ` planted ${plant}` : ''}`;
  expect(existsSync(SPRITES_TOOL), `the tool ${relative(REPO, SPRITES_TOOL)} exists`).toBe(true);
  const request = { params: { from: 'sprites', layers }, inputs: { file: aseprite(s).toString('base64') } };
  const r = spawnSync(process.execPath, [SPRITES_TOOL], {
    cwd: dirname(SPRITES_TOOL), input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, env: envWithPlant(plant), timeout: 300_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  let answer: Json = {};
  try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as Json; } catch (e) { expect.fail(`${what} answers one JSON line: ${message(e)}: ${(r.stdout ?? '').slice(0, 600)}`); }
  const outputs = Object.fromEntries(Object.entries((answer['outputs'] ?? {}) as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
  return { what, outputs, refused: typeof answer['refused'] === 'string' ? answer['refused'] : null };
}
export function imported(s: Sprite, layers: Layers, plant?: Plant): Ran {
  const ran = runImport(s, layers, plant);
  expect(ran.refused, `${ran.what} isn't refused`).toBeNull();
  return ran;
}

export function jsonOutput(ran: Ran, name: string): Json | string {
  const bytes = ran.outputs[name];
  if (!bytes) return `${ran.what} wrote no output ${name}; it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`;
  try { return JSON.parse(bytes.toString('utf8')) as Json; } catch (e) { return `${ran.what}'s output ${name} isn't JSON: ${message(e)}`; }
}

export interface Picture { width: number; height: number; rgba: Buffer }
export function decodePng(b: Buffer): Picture | string {
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) return 'it is no PNG';
  let [width, height, depth, color, interlace] = [0, 0, 0, 0, 0];
  let palette: Buffer = Buffer.alloc(0);
  let alpha: Buffer = Buffer.alloc(0);
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') [width, height, depth, color, interlace] = [data.readUInt32BE(0), data.readUInt32BE(4), data[8]!, data[9]!, data[12]!];
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') alpha = data;
    else if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (depth !== 8 || !channels || interlace) return `a PNG of depth ${depth}, color type ${color}, interlace ${interlace}, which the suite's reader doesn't read`;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= channels ? px[y * stride + x - channels]! : 0;
      const up = y > 0 ? px[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels]! : 0;
      const p = a + up - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      px[y * stride + x] = (v + [0, a, up, (a + up) >> 1, paeth][filter]!) & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = px.subarray(i * channels, (i + 1) * channels);
    const v: Rgba = color === 6 ? [s[0]!, s[1]!, s[2]!, s[3]!] : color === 2 ? [s[0]!, s[1]!, s[2]!, 255] : color === 4 ? [s[0]!, s[0]!, s[0]!, s[1]!] : color === 0 ? [s[0]!, s[0]!, s[0]!, 255]
      : [palette[s[0]! * 3]!, palette[s[0]! * 3 + 1]!, palette[s[0]! * 3 + 2]!, alpha[s[0]!] ?? 255];
    rgba.set(v, i * 4);
  }
  return { width, height, rgba };
}
export const pixelOf = (p: Picture, x: number, y: number): Rgba => [...p.rgba.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)] as Rgba;

export function clipFrames(ran: Ran, clip: string): number[] | string {
  const clips = jsonOutput(ran, 'clips');
  if (typeof clips === 'string') return clips;
  const c = clips[clip];
  if (!Array.isArray(c)) return `${ran.what}'s clips hold no clip ${clip}; they hold ${Object.keys(clips).join(', ') || 'none'}`;
  return c.map((f: Json) => Number(f?.['frame']));
}
export function frameImage(ran: Ran, clip: string, k: number): Picture | string {
  const frames = clipFrames(ran, clip);
  if (typeof frames === 'string') return frames;
  const n = frames[k];
  const bytes = n === undefined ? undefined : ran.outputs[`frame.${n}`];
  if (!bytes) return `${ran.what}'s clip ${clip} names no written frame at its frame ${k + 1} (it names ${frames.join(', ')})`;
  const p = decodePng(bytes);
  return typeof p === 'string' ? `${ran.what}'s frame.${n}: ${p}` : p;
}

const codes = (v: Rgba): string => v.map((c) => (Number.isInteger(c) ? String(c) : c.toFixed(2))).join(',');
const near = (got: Rgba, want: Rgba): boolean => (want[3] < 0.5 && got[3] === 0) || got.every((c, i) => Math.abs(c - want[i]!) <= 1);

export function stated(s: Sprite, want: Float64Array, probes: Probe[]): { probe: Probe; value: Rgba }[] {
  return probes.map((p) => ({ probe: p, value: codesAt(want, s.width, p.x, p.y) }));
}
export function probeProblems(s: Sprite, frame: Picture | string, want: Float64Array, probes: Probe[]): string[] {
  if (typeof frame === 'string') return [frame];
  if (frame.width !== s.width || frame.height !== s.height) return [`frame 1 is ${frame.width} × ${frame.height} px, where the file's frame is ${s.width} × ${s.height} px`];
  const out: string[] = [];
  for (const { probe: p, value } of stated(s, want, probes)) {
    const got = pixelOf(frame, p.x, p.y);
    if (!near(got, value)) out.push(`probe ${p.n} at (${p.x}, ${p.y}), over ${layersAt(s, p.x, p.y).join(', ')}: the frame has ${codes(got)}, where the fixture states ${codes(value)}`);
  }
  return out;
}
export function pixelProblems(frame: Picture | string, want: Float64Array, width: number, height: number, what: string, against = 'the fixture gives'): string[] {
  if (typeof frame === 'string') return [frame];
  if (frame.width !== width || frame.height !== height) return [`${what} is ${frame.width} × ${frame.height} px, where it is ${width} × ${height} px`];
  const out: string[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const got = pixelOf(frame, x, y);
    const value = codesAt(want, width, x, y);
    if (!near(got, value)) out.push(`${what}'s pixel (${x}, ${y}) is ${codes(got)}, where ${against} ${codes(value)}`);
  }
  return out;
}

export interface Fragment { nodes: Node[]; groups: Json[]; flipbooks: Json[]; problems: string[] }
export function fragmentOf(ran: Ran): Fragment {
  const doc = jsonOutput(ran, 'fragment');
  if (typeof doc === 'string') return { nodes: [], groups: [], flipbooks: [], problems: [doc] };
  const items = Object.values((doc['items'] ?? {}) as Record<string, Json>);
  const problems: string[] = [];
  const childrenOf = (parent: string | null): Json[] => items.filter((i) => (typeof i['parent'] === 'string' ? i['parent'] : null) === parent).sort((a, b) => (String(a['order']) < String(b['order']) ? -1 : String(a['order']) > String(b['order']) ? 1 : 0));
  const places = new Set<string>();
  const nodeOf = (i: Json): Node | null => {
    if (i['kind'] === 'group@1') {
      const blend = String(i['params']?.['blend'] ?? 'normal');
      if (!(BLENDS as readonly string[]).includes(blend)) { problems.push(`the group ${shown(i['name'])} blends by ${blend}, no mode groups take`); return null; }
      return { kind: 'group', name: String(i['name']), opacity: Number(i['params']?.['opacity'] ?? 1), blend: blend as Blend, children: childrenOf(String(i['id'])).map(nodeOf).filter((n): n is Node => n !== null) };
    }
    if (i['kind'] === 'marks@1') {
      const img = frameImage(ran, String(i['name']), 0);
      if (typeof img === 'string') { problems.push(`the flipbook ${shown(i['name'])}: ${img}`); return null; }
      places.add(shown(i['at']?.['pos']));
      return { kind: 'image', name: String(i['name']), opacity: 1, blend: 'normal', at: (x, y) => (x < img.width && y < img.height ? pixelOf(img, x, y) : null) };
    }
    problems.push(`the fragment holds an item ${shown(i['id'])} of kind ${shown(i['kind'])}, neither a group@1 nor a marks@1 flipbook`);
    return null;
  };
  const nodes = childrenOf(null).map(nodeOf).filter((n): n is Node => n !== null);
  if (places.size > 1) problems.push(`the flipbooks sit at ${[...places].join(' and ')}, where the layers of one frame lie over each other`);
  const flipbooks = items.filter((i) => i['kind'] === 'marks@1');
  const groups = items.filter((i) => i['kind'] === 'group@1');
  return { nodes, groups, flipbooks, problems };
}
export function fragmentDrawn(f: Fragment, s: Sprite): Float64Array | string {
  if (f.problems.length) return f.problems.join('; ');
  try { return compose(f.nodes, s.width, s.height); } catch (e) { return message(e); }
}
export function drawnProblems(s: Sprite, drawn: Float64Array | string, merged: Picture | string, probes?: Probe[]): string[] {
  if (typeof drawn === 'string') return [`the fragment can't be drawn: ${drawn}`];
  if (typeof merged === 'string') return [`the merge frame can't be read: ${merged}`];
  if (!probes) return pixelProblems(merged, drawn, s.width, s.height, 'the merge frame 1', 'the fragment drawn at frame 1 gives');
  const out: string[] = [];
  for (const p of probes) {
    const [got, value] = [codesAt(drawn, s.width, p.x, p.y), pixelOf(merged, p.x, p.y)];
    if (!near(value, got)) out.push(`probe ${p.n} at (${p.x}, ${p.y}), over ${layersAt(s, p.x, p.y).join(', ')}: the fragment draws ${codes(got)}, where merge gives ${codes(value)}`);
  }
  return out;
}


export function none(lines: string[], what: string): void {
  expect(lines, what).toEqual([]);
}
export function namedIn(lines: string[], patterns: RegExp[], what: string): void {
  expect(lines.length, `${what}: the check fails`).toBeGreaterThan(0);
  const hit = lines.find((l) => patterns.every((p) => p.test(l)));
  expect(hit ?? `no line names ${patterns.map(String).join(' and ')}: ${lines.join(' | ')}`, what).toBe(hit);
  console.log(`${what}: ${hit}`);
}
