import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  CASTLE, CASTLE_LOOK, REPO, decodePng, isObject, readIds, readNamed, runGpu, shown, view3dCall, writeJson,
  type Ids, type Image, type JsonObject, type JsonValue, type ViewFrame,
} from '../422/helpers.ts';

export { REPO, inconclusive, requireMetal, sha256, shown, useDir, useGpu, type Image, type JsonObject, type JsonValue } from '../422/helpers.ts';

export const AC = {
  opens: '#6093.eb2fcb68',
  night: '#6093.9efacc29',
  spires: '#6093.b59f1c47',
  trail: '#6093.397a7779',
  castleKept: '#6093.aba25401',
  shown: '#6093.ccbf29a8',
} as const;

export const ISSUE = 6093;
export const STORYBOOK = 'packs/examples/storybook-castle.json';
export const STORYBOOK_LOOK = 'packs/examples/storybook-castle.look.json';
export const SIZE: [number, number] = [1280, 800];
export const FPS = 60;
export const TOP_FIFTH_L = 0.4;
export const MOON_ACROSS_PX = 12;
export const WARM_SHARE = 0.003;
export const SPIRES = 9;
export const SPIRE_RATIO = 2.5;
export const ROUND_TOWERS = 6;
export const TRAIL_PX = 200;
export const TRAIL_GAP_S = 0.5;
export const SQUARE_TOWER = 'composites.tower@1';

export interface Scene { name: string; doc: JsonObject; look: JsonObject }

const readRepoJson = (path: string): JsonObject => JSON.parse(readFileSync(join(REPO, path), 'utf8')) as JsonObject;
export const copyOf = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function storybook(): Scene {
  expect(existsSync(join(REPO, STORYBOOK)), `${STORYBOOK} is in the checkout`).toBe(true);
  expect(existsSync(join(REPO, STORYBOOK_LOOK)), `${STORYBOOK_LOOK} is in the checkout`).toBe(true);
  return { name: 'the storybook castle', doc: readRepoJson(STORYBOOK), look: readRepoJson(STORYBOOK_LOOK) };
}

export const castleExample = (): Scene => ({ name: 'the castle example', doc: readRepoJson(CASTLE), look: readRepoJson(CASTLE_LOOK) });

export const itemsOf = (doc: JsonObject): [string, JsonObject][] =>
  Object.entries(isObject(doc['items']) ? doc['items'] : {}).filter((e): e is [string, JsonObject] => isObject(e[1]));

export const kindOf = (item: JsonObject): string => (typeof item['kind'] === 'string' ? item['kind'] : '');

export function spanSeconds(doc: JsonObject): number {
  const span = isObject(doc['transport']) ? doc['transport']['span'] : undefined;
  const m = typeof span === 'string' ? /^(\d+(?:\.\d+)?)(s|ms)$/.exec(span) : null;
  expect(m, `the document's transport.span is a time such as "12s", got ${shown(span)}`).not.toBeNull();
  return m![2] === 'ms' ? Number(m![1]) / 1000 : Number(m![1]);
}

export const threeTimes = (doc: JsonObject): number[] => { const s = spanSeconds(doc); return [0, s / 2, s]; };
export const middleOf = (doc: JsonObject): number => spanSeconds(doc) / 2;

function packFolders(doc: JsonObject): string[] {
  const named = Array.isArray(doc['packs']) ? doc['packs'] : [];
  return named.filter((p): p is string => typeof p === 'string').map((p) => {
    const m = /^[^/]+\/([^@]+)@(.+)$/.exec(p);
    return join(REPO, 'packs', m ? `${m[1]}-${m[2]}` : p);
  });
}

export function withoutItems(doc: JsonObject, drop: (id: string, item: JsonObject) => boolean): JsonObject {
  const out = copyOf(doc);
  const items = out['items'] as JsonObject;
  const gone = Object.keys(items).filter((id) => drop(id, items[id] as JsonObject));
  for (const id of gone) delete items[id];
  if (isObject(out['channels'])) {
    const channels = out['channels'];
    for (const [name, c] of Object.entries(channels)) {
      const target = isObject(c) && typeof c['target'] === 'string' ? c['target'] : '';
      if (gone.some((id) => target.startsWith(`items/${id}/`))) delete channels[name];
    }
  }
  return out;
}

export type Target = 'final' | 'linear' | 'ids';
export interface Shot { t: number; reply: JsonObject; frame: JsonObject | null }

export function drawScenes(bin: string, out: string, scenes: { scene: Scene; times: number[]; targets: Target[] }[]): Shot[][] {
  const calls: JsonObject[] = [];
  const where: [number, number][] = [];
  scenes.forEach(({ scene, times, targets }, s) => {
    const doc = writeJson(out, `scene-${s}`, scene.doc);
    times.forEach((t, k) => {
      calls.push(view3dCall({ doc, look: scene.look, size: SIZE, fps: FPS, from: Math.round(t * FPS), frames: 1, capture: 'every', targets, packs: packFolders(scene.doc) }));
      where.push([s, k]);
    });
  });
  const replies = runGpu(bin, out, calls);
  const shots: Shot[][] = scenes.map(() => []);
  replies.forEach((reply, i) => {
    const [s, k] = where[i]!;
    const frames = Array.isArray(reply['frames']) ? reply['frames'] : [];
    const frame = frames.find((f): f is JsonObject => isObject(f)) ?? null;
    shots[s]![k] = { t: scenes[s]!.times[k]!, reply, frame };
  });
  return shots;
}

export function refusalsOf(shot: Shot): string[] {
  const out: string[] = [];
  if (shot.reply['code'] !== undefined) out.push(`at ${shot.t} s the view refuses the document: ${shown(shot.reply)}`);
  else if (!shot.frame) out.push(`at ${shot.t} s the view drew no frame: ${shown(shot.reply)}`);
  const notices = shot.frame && Array.isArray(shot.frame['notices']) ? shot.frame['notices'] : [];
  for (const n of notices) {
    if (!isObject(n)) continue;
    const named = ['item', 'lights', 'dropped'].some((k) => (Array.isArray(n[k]) ? n[k].length > 0 : typeof n[k] === 'string'));
    if (named) out.push(`at ${shot.t} s the view leaves items out: ${shown(n)}`);
  }
  return out;
}

export function finalOf(out: string, shot: Shot): Image {
  expect(refusalsOf(shot), `at ${shot.t} s the view draws the document`).toEqual([]);
  const png = decodePng(readNamed(out, (shot.frame!['final'] as string | undefined) ?? null, 'png', `the final frame at ${shot.t} s`));
  expect([png.width, png.height], `the frame at ${shot.t} s is ${SIZE[0]} × ${SIZE[1]}`).toEqual(SIZE);
  return png;
}

export function idsOf(out: string, shot: Shot): Ids {
  const f = shot.frame!;
  const picks = isObject(f['picks']) ? new Map(Object.entries(f['picks']).map(([k, id]) => [Number(k), String(id)])) : null;
  const frame: ViewFrame = { frame: Number(f['frame']), final: null, linear: null, ids: (f['ids'] as string | undefined) ?? null, picks, gpu_ms: null, gpu_bytes: null, splits: null, notices: [] };
  return readIds(out, frame, `the object-ID frame at ${shot.t} s`);
}

export interface Linear { width: number; height: number; lum: (x: number, y: number) => number }
export function linearOf(out: string, shot: Shot): Linear {
  const file = readNamed(out, (shot.frame!['linear'] as string | undefined) ?? null, 'f32', `the linear frame at ${shot.t} s`);
  expect(file.length, `the linear frame at ${shot.t} s holds ${SIZE[0]} × ${SIZE[1]} f32 RGBA pixels`).toBe(SIZE[0] * SIZE[1] * 16);
  return {
    width: SIZE[0], height: SIZE[1],
    lum: (x, y) => { const o = (y * SIZE[0] + x) * 16; return 0.2126 * file.readFloatLE(o) + 0.7152 * file.readFloatLE(o + 4) + 0.0722 * file.readFloatLE(o + 8); },
  };
}

export type Lab = [number, number, number];
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function oklabOfLinear(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const oklabOfSrgb8 = (r: number, g: number, b: number): Lab => oklabOfLinear(toLinear(r / 255), toLinear(g / 255), toLinear(b / 255));
export const hueOf = (lab: Lab): number => ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
export const chromaOf = (lab: Lab): number => Math.hypot(lab[1], lab[2]);
const pixel = (img: Image, x: number, y: number): [number, number, number] => {
  const o = (y * img.width + x) * img.channels;
  return [img.rgba[o]!, img.rgba[o + 1]!, img.rgba[o + 2]!];
};
export const labAt = (img: Image, x: number, y: number): Lab => oklabOfSrgb8(...pixel(img, x, y));

export function blankness(img: Image): string[] {
  const counts = new Map<number, number>();
  for (let i = 0; i < img.width * img.height; i++) {
    const o = i * img.channels;
    const key = (img.rgba[o]! << 16) | (img.rgba[o + 1]! << 8) | img.rgba[o + 2]!;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const common = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const c = [(common >> 16) & 255, (common >> 8) & 255, common & 255];
  let apart = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    const o = i * img.channels;
    if (Math.max(Math.abs(img.rgba[o]! - c[0]!), Math.abs(img.rgba[o + 1]! - c[1]!), Math.abs(img.rgba[o + 2]! - c[2]!)) > 8) apart++;
  }
  const share = apart / (img.width * img.height);
  return share >= 0.01 ? [] : [`only ${(share * 100).toFixed(3)} % of the frame's pixels differ from its most common color, rgb(${c.join(', ')}), by more than 8 levels: the frame is blank`];
}

export function topFifthFailures(img: Image): string[] {
  const rows = Math.floor(img.height / 5);
  let L = 0; let b = 0; let n = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < img.width; x++) { const lab = labAt(img, x, y); L += lab[0]; b += lab[2]; n++; }
  const out: string[] = [];
  if (!(L / n < TOP_FIFTH_L)) out.push(`the top fifth of the middle frame averages OKLab L ${(L / n).toFixed(3)}, not darker than ${TOP_FIFTH_L}`);
  if (!(b / n < 0)) out.push(`the top fifth of the middle frame averages OKLab b ${(b / n).toFixed(4)}, not below 0 (violet to blue)`);
  return out;
}

export interface Blob { pixels: number; width: number; height: number; peak: number; at: [number, number] }
export function skyBlobs(img: Image, ids: Ids, lin: Linear): Blob[] {
  const w = img.width; const h = img.height;
  let skyL = 0; let skyN = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ids.at(x, y) === null) { skyL += labAt(img, x, y)[0]; skyN++; }
  const floor = (skyN ? skyL / skyN : 0) + 0.25;
  const bright = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ids.at(x, y) === null && labAt(img, x, y)[0] >= floor) bright[y * w + x] = 1;
  const seen = new Uint8Array(w * h);
  const blobs: Blob[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!bright[i] || seen[i]) continue;
    const stack = [i]; seen[i] = 1;
    let pixels = 0; let x0 = w; let x1 = -1; let y0 = h; let y1 = -1; let peak = -Infinity;
    while (stack.length) {
      const j = stack.pop()!; const x = j % w; const y = (j - x) / w;
      pixels++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      peak = Math.max(peak, lin.lum(x, y));
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (bright[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
    }
    blobs.push({ pixels, width: x1 - x0 + 1, height: y1 - y0 + 1, peak, at: [x0, y0] });
  }
  return blobs.sort((a, b) => b.pixels - a.pixels);
}

export function moonFailures(blobs: Blob[]): string[] {
  const moon = blobs[0];
  if (!moon) return ['no bright disk shows in the sky of the middle frame: no moon'];
  const out: string[] = [];
  if (!(moon.width >= MOON_ACROSS_PX && moon.height >= MOON_ACROSS_PX)) out.push(`the sky's largest bright shape, at (${moon.at.join(', ')}), is ${moon.width} × ${moon.height} px, not a disk at least ${MOON_ACROSS_PX} px across: no moon`);
  else if (!(moon.pixels >= 0.6 * (Math.PI / 4) * moon.width * moon.height)) out.push(`the sky's largest bright shape, at (${moon.at.join(', ')}), fills ${moon.pixels} of its ${moon.width} × ${moon.height} px box, not a disk`);
  const brighter = blobs.slice(1).filter((s) => !(moon.peak > s.peak));
  if (brighter.length) out.push(`${brighter.length} star(s) shine at least as bright as the moon (moon peak ${moon.peak.toPrecision(4)}, brightest star ${Math.max(...brighter.map((s) => s.peak)).toPrecision(4)})`);
  return out;
}

export function warmShare(img: Image, ids: Ids): number {
  let warm = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (ids.at(x, y) === null) continue;
    const lab = labAt(img, x, y);
    const hue = hueOf(lab);
    if (lab[0] >= 0.7 && chromaOf(lab) >= 0.06 && hue >= 25 && hue <= 105) warm++;
  }
  return warm / (img.width * img.height);
}

export const warmFailures = (share: number): string[] =>
  share >= WARM_SHARE ? [] : [`${(share * 100).toFixed(3)} % of the middle frame's pixels are warm highlights on the castle, not at least ${WARM_SHARE * 100} %`];

export function nightFailures(out: string, shot: Shot): string[] {
  const img = finalOf(out, shot);
  const ids = idsOf(out, shot);
  const lin = linearOf(out, shot);
  return [...topFifthFailures(img), ...moonFailures(skyBlobs(img, ids, lin)), ...warmFailures(warmShare(img, ids))];
}

export function unlit(doc: JsonObject): JsonObject {
  const lights = new Set(['light.point@1', 'light.spot@1', 'light.area@1', 'composites.lamp@1']);
  const dark = withoutItems(doc, (_, item) => lights.has(kindOf(item)));
  const strip = (v: JsonValue): void => {
    if (Array.isArray(v)) { v.forEach(strip); return; }
    if (!isObject(v)) return;
    for (const k of Object.keys(v)) if (/^emissi/.test(k)) delete v[k]; else strip(v[k]!);
  };
  strip(dark['items']!);
  return dark;
}

export function withoutMoon(doc: JsonObject): JsonObject {
  const out = copyOf(doc);
  for (const [, item] of itemsOf(out)) if (kindOf(item) === 'sky@1' && isObject(item['params'])) delete item['params']['moon'];
  return out;
}

type Outline = [number, number][];
function outlineOf(item: JsonObject): Outline {
  const params = isObject(item['params']) ? item['params'] : {};
  const raw = Array.isArray(params['outline']) ? params['outline'] : [];
  const pts = raw.filter((p): p is JsonValue[] => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number').map((p) => [p[0] as number, p[1] as number] as [number, number]);
  const scale = isObject(item['at']) ? item['at']['scale'] : undefined;
  const [sr, sy] = Array.isArray(scale) && scale.length === 3 ? [Math.max(Number(scale[0]), Number(scale[2])), Number(scale[1])] : typeof scale === 'number' ? [scale, scale] : [1, 1];
  return pts.map(([r, y]) => [Math.abs(r) * sr, y * sy]);
}

export interface Spire { id: string; height: number; base: number; tip: number; gold: boolean }
export function spireOf(id: string, item: JsonObject, doc: JsonObject, look: JsonObject): Spire | null {
  if (kindOf(item) !== 'lathe@1') return null;
  const o = outlineOf(item);
  if (o.length < 2) return null;
  const ys = o.map((p) => p[1]);
  const lo = Math.min(...ys); const hi = Math.max(...ys);
  const widest = Math.max(...o.map((p) => p[0]));
  const base = Math.max(...o.filter((p) => p[1] === lo).map((p) => p[0]));
  const tip = Math.max(...o.filter((p) => p[1] === hi).map((p) => p[0]));
  if (!(widest > 0) || tip > 0.01 * widest) return null;
  const params = isObject(item['params']) ? item['params'] : {};
  const bands = Array.isArray(params['bands']) ? params['bands'] : [];
  const gold = bands.some((b) => isObject(b) && isGold(colorOfMaterial(b['material'], doc, look)));
  return { id, height: hi - lo, base: base > 0 ? base : widest, tip, gold };
}

export function isRoundTower(item: JsonObject): boolean {
  if (kindOf(item) !== 'lathe@1') return false;
  const params = isObject(item['params']) ? item['params'] : {};
  if (params['rim'] !== undefined || (typeof params['sweep'] === 'number' && params['sweep'] < 360)) return false;
  const o = outlineOf(item);
  for (let i = 1; i < o.length; i++) {
    const [r0, y0] = o[i - 1]!; const [r1, y1] = o[i]!;
    const r = Math.max(r0, r1);
    if (r > 0 && Math.abs(r1 - r0) <= 0.1 * r && Math.abs(y1 - y0) >= 2 * r) return true;
  }
  return false;
}

function colorOfMaterial(m: JsonValue | undefined, doc: JsonObject, look: JsonObject): Lab | null {
  const items = isObject(doc['items']) ? doc['items'] : {};
  const mat = typeof m === 'string' ? items[m] : m;
  if (!isObject(mat)) return null;
  const params = isObject(mat['params']) ? mat['params'] : mat;
  const paint = isObject(params['paint']) && isObject(params['paint']['fill']) ? params['paint']['fill'] : undefined;
  return colorOf(params['base_color'] ?? paint, look);
}

function colorOf(c: JsonValue | undefined, look: JsonObject, depth = 0): Lab | null {
  if (depth > 4 || c === undefined || c === null) return null;
  if (Array.isArray(c) && c.length >= 3 && c.every((v) => typeof v === 'number')) return oklabOfLinear(c[0] as number, c[1] as number, c[2] as number);
  if (typeof c === 'string') {
    const hex = /^#([0-9a-f]{6})/i.exec(c);
    if (hex) { const n = parseInt(hex[1]!, 16); return oklabOfSrgb8((n >> 16) & 255, (n >> 8) & 255, n & 255); }
    const roles = isObject(look['roles']) ? look['roles'] : {};
    const palette = isObject(look['palette']) ? look['palette'] : {};
    return colorOf(roles[c] ?? palette[c], look, depth + 1);
  }
  if (isObject(c) && typeof c['role'] === 'string') return colorOf(c['role'], look, depth + 1);
  return null;
}

export const isGold = (lab: Lab | null): boolean => lab !== null && lab[0] >= 0.5 && chromaOf(lab) >= 0.05 && hueOf(lab) >= 50 && hueOf(lab) <= 110;

export function castleShapeFailures(scene: Scene): string[] {
  const items = itemsOf(scene.doc);
  const spires = items.map(([id, item]) => spireOf(id, item, scene.doc, scene.look)).filter((s): s is Spire => s !== null);
  const tall = spires.filter((s) => s.height >= SPIRE_RATIO * s.base);
  const banded = tall.filter((s) => s.gold);
  const towers = items.filter(([, item]) => isRoundTower(item));
  const square = items.filter(([, item]) => kindOf(item) === SQUARE_TOWER).map(([id]) => id);
  const out: string[] = [];
  if (tall.length < SPIRES) out.push(`${scene.name}: ${tall.length} lathe@1 spires narrow to a point and stand at least ${SPIRE_RATIO} times their base radius (${spires.filter((s) => !tall.includes(s)).map((s) => `${s.id} ${(s.height / s.base).toFixed(2)}×`).join(', ') || 'no others'}), not at least ${SPIRES}`);
  const bare = tall.filter((s) => !s.gold).map((s) => s.id);
  if (bare.length || banded.length < SPIRES) out.push(`${scene.name}: ${banded.length} spires carry a gold band, not at least ${SPIRES}${bare.length ? `; without one: ${bare.join(', ')}` : ''}`);
  if (towers.length < ROUND_TOWERS) out.push(`${scene.name}: ${towers.length} round towers (lathe@1 with a straight round wall at least a diameter tall), not at least ${ROUND_TOWERS}`);
  if (square.length) out.push(`${scene.name}: it holds ${SQUARE_TOWER} items: ${square.join(', ')}`);
  return out;
}

export const trailIds = (doc: JsonObject): string[] => itemsOf(doc).filter(([, item]) => kindOf(item) === 'particles@1').map(([id]) => id);
export const withoutTrail = (doc: JsonObject): JsonObject => withoutItems(doc, (_, item) => kindOf(item) === 'particles@1');

export function differingPixels(a: Image, b: Image): number {
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const o = i * a.channels;
    if (a.rgba[o] !== b.rgba[o] || a.rgba[o + 1] !== b.rgba[o + 1] || a.rgba[o + 2] !== b.rgba[o + 2]) n++;
  }
  return n;
}

export const trailTimes = (doc: JsonObject): number[] => { const mid = middleOf(doc); return [mid, mid + TRAIL_GAP_S]; };

export function trailFailures(name: string, withTrail: [Image, Image], noTrail: [Image, Image], times: number[], trails: string[]): string[] {
  const out: string[] = [];
  if (!trails.length) out.push(`${name}: it holds no particles@1 item`);
  const moved = differingPixels(...withTrail);
  if (moved < TRAIL_PX) out.push(`${name}: the frames at ${times[0]} s and ${times[1]} s differ in ${moved} px, not at least ${TRAIL_PX}`);
  const still = differingPixels(...noTrail);
  if (still !== 0) out.push(`${name}: with the trail removed the frames at ${times[0]} s and ${times[1]} s differ in ${still} px, not none`);
  return out;
}

export function withCameraZoom(doc: JsonObject): JsonObject {
  const out = copyOf(doc);
  const cam = typeof out['camera'] === 'string' ? out['camera'] : itemsOf(out).find(([, i]) => kindOf(i) === 'camera@1')?.[0];
  const item = cam ? (out['items'] as JsonObject)[cam] : undefined;
  const fov = isObject(item) && isObject(item['params']) && typeof item['params']['fov'] === 'number' ? item['params']['fov'] : 40;
  const span = spanSeconds(out);
  out['channels'] = { ...(isObject(out['channels']) ? out['channels'] : {}), zoom_6093: { target: `items/${cam}/params/fov`, type: 'f32', keys: { k0: { t: '0s', value: fov, interp: 'linear' }, k1: { t: `${span}s`, value: fov + 10, interp: 'linear' } } } };
  return out;
}

export function withUnknownItem(doc: JsonObject): JsonObject {
  const out = copyOf(doc);
  (out['items'] as JsonObject)['tower_6093_unknown'] = { kind: 'storybook.unknown_tower@1', params: { height: 10 }, at: { pos: [0, 0, 0] } };
  return out;
}

export const cameraOnly = (doc: JsonObject): JsonObject => withoutItems(doc, (id, item) => kindOf(item) !== 'camera@1' && id !== doc['camera']);

export interface Git { status: number | null; stdout: string; stderr: string }
export function git(args: string[]): Git {
  const env = { ...process.env };
  delete env['GIT_DIR'];
  delete env['GIT_WORK_TREE'];
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 1 << 28 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export const KEPT = [CASTLE, CASTLE_LOOK];
const OWN = /^tests\/acceptance\/6093(-[^/]+)?\//;
const RECORD = /(^|\/)(TASTE|taste|taste-call)\.json$/;

export function changedRecordFailures(changed: string[]): string[] {
  return changed.filter((p) => !OWN.test(p) && (p.startsWith('tests/acceptance/') || p.startsWith('tests/goldens/') || RECORD.test(p)))
    .map((p) => `${p} changed: an acceptance test or record outside this issue's own suite`);
}

export function keptBytesFailures(base: string, files: Map<string, Buffer>): string[] {
  const out: string[] = [];
  for (const [path, bytes] of files) {
    const r = spawnSync('git', ['show', `${base}:${path}`], { cwd: REPO, maxBuffer: 1 << 28, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GIT_DIR' && k !== 'GIT_WORK_TREE')) });
    if (r.status !== 0) { out.push(`${path} is not on main at ${base}: ${String(r.stderr).trim()}`); continue; }
    if (!Buffer.from(r.stdout).equals(bytes)) out.push(`${path} is not byte-identical to main's at ${base.slice(0, 10)}`);
  }
  return out;
}


export const readNamedPng = (out: string, shot: Shot): Buffer => readNamed(out, (shot.frame!['final'] as string | undefined) ?? null, 'png', `the final frame at ${shot.t} s`);

export interface RecordedCall { problems: string[]; verdict: string; who: string; when: string; note: string; screenshots: Record<string, JsonValue> }
export function isRecordedCall(v: JsonValue, criterion: string): RecordedCall {
  const c = isObject(v) ? v : {};
  const problems: string[] = [];
  if (!isObject(v)) problems.push('TASTE.json is not an object');
  if (c['issue'] !== ISSUE) problems.push(`issue is ${shown(c['issue'])}, not ${ISSUE}`);
  if (c['criterion'] !== criterion) problems.push(`criterion is ${shown(c['criterion'])}, not ${criterion}`);
  if (c['verdict'] !== 'looks_right' && c['verdict'] !== 'looks_wrong') problems.push(`verdict is ${shown(c['verdict'])}, not looks_right or looks_wrong`);
  if (!(typeof c['who'] === 'string' && c['who'].trim())) problems.push('who made the call is not named');
  if (!(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']))) problems.push(`when is ${shown(c['when'])}, not an ISO 8601 time`);
  const maker = c['maker'];
  if (!(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker))) problems.push(`maker is ${shown(maker)}, not a person or an agent`);
  const screenshots = isObject(c['screenshots']) ? c['screenshots'] : {};
  if (!isObject(c['screenshots'])) problems.push('screenshots, by name, are missing');
  return { problems, verdict: String(c['verdict']), who: String(c['who']), when: String(c['when']), note: typeof c['note'] === 'string' ? c['note'] : '', screenshots };
}
