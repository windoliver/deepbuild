import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  DOC, FLICKS, REPO, bgra, blake3, blocked, decodePng, getEvidence, isObject, n, present, putEvidence, runShow, scenario, sha256, show,
  type JsonObject, type JsonValue,
} from '../501/helpers.ts';

export { TIMEOUT, failsNaming, none, useShow, useTemp } from '../501/helpers.ts';

export const AC = { 1: 'AC1 #5607', 2: 'AC2 #5607', 3: 'AC3 #5607' } as const;
export const SET = 'full,test-export-guards,test-encode-tools';
export const IGNORES_FAILED = 'export_ignores_failed_buffers';
export const KEEPS_FRAMES = 'fidelity_keeps_frames';

type Box = [number, number, number, number];
interface Apart { pixels: number; box: Box }

const SURFACE_TOOL = 'test-frames@1.0.0';
const GUARDS = { 'test.guards': '^1' };

const apartInWords = (a: Apart): string => `${n(a.pixels)} pixels, all inside the box [${a.box.join(', ')}] (x, y, w, h)`;

function apartOf(reference: Buffer, drawn: Buffer, width: number): Apart | null {
  if (reference.length !== drawn.length) throw Error(`the pictures hold ${reference.length} and ${drawn.length} bytes`);
  let [pixels, x0, y0, x1, y1] = [0, Infinity, Infinity, -1, -1];
  for (let i = 0; i < reference.length; i += 4) {
    if (reference.readUInt32LE(i) === drawn.readUInt32LE(i)) continue;
    const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
    pixels++;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return pixels === 0 ? null : { pixels, box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] };
}

function apartOfBoxes(boxes: readonly Box[]): Apart {
  const [x0, y0] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1]))];
  const [x1, y1] = [Math.max(...boxes.map((b) => b[0] + b[2])), Math.max(...boxes.map((b) => b[1] + b[3]))];
  return { pixels: boxes.reduce((sum, b) => sum + b[2] * b[3], 0), box: [x0, y0, x1 - x0, y1 - y0] };
}

const redraw = (id: string, box: Box, frame: number, order: string): JsonObject =>
  ({ id, kind: 'test.redraw@1', name: `Redraw ${id}`, order, params: { box, fill: 'ink', again: 'ground', frame } });

function folders(dir: string): { evidence: string; delivery: string } {
  const made = { evidence: join(dir, 'evidence'), delivery: join(dir, 'delivery') };
  for (const folder of Object.values(made)) mkdirSync(folder, { recursive: true });
  return made;
}

const span = (from: number, to: number, fps: number): JsonValue => [(from * FLICKS) / fps, (to * FLICKS) / fps];

const PAGE_SIZE: [number, number] = [1440, 948];
const PAGE_FPS = 60;
const PAGE_FRAMES = 30;
const NEAR_END = 28;
const SHARDS = 3;
const ODD_BOX: Box = [1200, 80, 60, 32];

function closingLook(evidence: string): string {
  const film = JSON.parse(readFileSync(join(REPO, 'packs', 'studio-1.0.0', 'looks', 'physical_film.json'), 'utf8')) as JsonObject;
  return putEvidence(evidence, Buffer.from(JSON.stringify({ ...film, id: 'closing_page', edges: { role: 'ink', width: 2, angle: 30 }, bloom: { intensity: 0.2, radius: 0.85 } })));
}

function closingPage(evidence: string, oddSecondDraw: boolean): JsonObject {
  const words = (text: string, size: number, pos: number[]): JsonObject =>
    ({ kind: 'mark.text@1', params: { text, font: 'body', size, size_space: 'world', facing: 'fixed', paint: { fill: { role: 'ink' } } }, at: { pos } });
  const block = (size: number[], pos: number[], material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
  const parts: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.5, 0.5, 7], target: [0, 0, 0], fov: 36 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 0.97, 0.92], shadow: true }, at: { rot: [-50, 28, 0] } },
    sky: { kind: 'sky@1', params: { top: [0.5, 0.56, 0.66, 1], low: [0.75, 0.74, 0.7, 1], ambient_top: [0.35, 0.37, 0.42], ambient_low: [0.2, 0.2, 0.2] } },
    paper: { kind: 'material@1', params: { base_color: [0.86, 0.83, 0.76, 1], roughness: 0.9, metallic: 0 } },
    brass: { kind: 'material@1', params: { base_color: [0.72, 0.5, 0.2, 1], roughness: 0.35, metallic: 1 } },
    pane: { kind: 'material@1', params: { base_color: [0.9, 0.97, 1, 1], roughness: 0.05, metallic: 0, transmission: 1, ior: 1.5 } },
    lamp: { kind: 'material@1', params: { base_color: [0, 0, 0, 1], emission: [1, 0.75, 0.4, 1], emission_strength: 8, roughness: 1 } },
    page: block([3.4, 2.2, 0.04], [0, 0, 0], 'paper'),
    heading: words('Where the energy went', 0.22, [-0.2, 0.75, 0.03]),
    line_a: words('Every joule that came in', 0.13, [-0.4, 0.35, 0.03]),
    line_b: words('left again as motion, light or heat.', 0.13, [-0.2, 0.12, 0.03]),
    weight: block([0.4, 0.4, 0.4], [-1.1, -0.65, 0.24], 'brass'),
    glass: block([0.9, 0.7, 0.08], [-0.2, 0.2, 0.5], 'pane'),
    filament: block([0.3, 0.08, 0.08], [1.1, -0.55, 0.3], 'lamp'),
    caption: { kind: 'text@1', params: { text: 'The end', font: 'body', size: 36, box: { w: 320, h: 48 }, paint: { fill: { role: 'ink' } } }, at: { pos: [560, 760, 0] } },
  };
  const items: JsonObject = Object.fromEntries(Object.entries(parts).map(([id, part], i) => [id, { id, name: id, order: `a${String(i).padStart(2, '0')}`, ...part }]));
  if (oddSecondDraw) items['odd'] = redraw('odd', ODD_BOX, NEAR_END, 'b00');
  return {
    format: 1, profile: 'scene', title: 'A closing page', description: 'A #5607 acceptance fixture: a page with text, glass, a glow, ink edges and a label over it.',
    size: PAGE_SIZE, camera: 'cam', look: { asset: 'closing_page@1' },
    assets: { closing_page: { sha256: closingLook(evidence), license: { id: 'Apache-2.0', terms: 'https://www.apache.org/licenses/LICENSE-2.0', shareable: true, credit: 'studio@1' } } },
    transport: { span: (PAGE_FRAMES * FLICKS) / PAGE_FPS, frame_rate: [PAGE_FPS, 1] },
    requires: { modules: { scene3d: '^1', ...(oddSecondDraw ? GUARDS : {}) } },
    items,
    channels: { push: { target: 'items/cam/params/position/2', type: 'f32', keys: { k0: { t: 0, value: 7, interp: 'linear' }, k1: { t: (PAGE_FRAMES * FLICKS) / PAGE_FPS, value: 6.4, interp: 'linear' } } } },
  };
}

interface PageAsk { out: string; from: number; to: number; codec: 'png_seq' | 'h264'; shards: number }
const pageExport = (a: PageAsk): JsonObject =>
  ({ call: 'export', doc: DOC.a, out: a.out, frame_rate: [PAGE_FPS, 1], range: span(a.from, a.to, PAGE_FPS), video: { codec: a.codec }, shards: a.shards, readback: true });

function rawFrame(evidence: string, reply: JsonObject, at: number, what: string): Buffer | string {
  const kept = isObject(reply['readback']) && Array.isArray(reply['readback']['frames']) ? reply['readback']['frames'][at] : undefined;
  if (reply['outcome'] !== 'exported' || typeof kept !== 'string') return `${what} isn't exported with frame ${NEAR_END}'s raw bytes: ${show(reply, 1200)}`;
  return getEvidence(evidence, kept, what);
}

function unlikeReference(reference: Buffer, drawn: Buffer | string, what: string): string[] {
  if (typeof drawn === 'string') return [drawn];
  const apart = apartOf(reference, drawn, PAGE_SIZE[0]);
  return apart ? [`frame ${NEAR_END} drawn by ${what} differs from the fresh seek's picture in ${apartInWords(apart)}`] : [];
}

export function freshSeek(bin: string, dir: string, oddSecondDraw = false): Buffer {
  const { evidence, delivery } = folders(dir);
  const what = `a fresh seek to frame ${NEAR_END} in its own process`;
  const [shown, reply] = runShow(bin, scenario(evidence, [
    present(DOC.a, closingPage(evidence, oddSecondDraw)), pageExport({ out: join(delivery, 'seek'), from: NEAR_END, to: NEAR_END + 1, codec: 'png_seq', shards: 1 }),
  ]), what) as [JsonObject, JsonObject];
  if (shown['outcome'] !== 'presented') throw Error(`the closing page isn't presented: ${show(shown)}`);
  const raw = rawFrame(evidence, reply, 0, what);
  if (typeof raw === 'string') throw Error(raw);
  return raw;
}

export function continuousPlay(bin: string, dir: string, reference: Buffer, oddSecondDraw = false): string[] {
  const { evidence, delivery } = folders(dir);
  const what = 'continuous play from the start';
  const seekFirst = oddSecondDraw ? [pageExport({ out: join(delivery, 'seek'), from: NEAR_END, to: NEAR_END + 1, codec: 'png_seq', shards: 1 })] : [];
  const replies = runShow(bin, scenario(evidence, [
    present(DOC.a, closingPage(evidence, oddSecondDraw)), ...seekFirst, pageExport({ out: join(delivery, 'play'), from: 0, to: PAGE_FRAMES, codec: 'png_seq', shards: 1 }),
  ]), what);
  return unlikeReference(reference, rawFrame(evidence, replies.at(-1)!, NEAR_END, what), what);
}

export function secondDrawInShards(bin: string, dir: string, reference: Buffer): string[] {
  const { evidence, delivery } = folders(dir);
  const what = `an export in ${SHARDS} shards`;
  const [, reply] = runShow(bin, scenario(evidence, [
    present(DOC.a, closingPage(evidence, false)), pageExport({ out: join(delivery, 'page.mp4'), from: 0, to: PAGE_FRAMES, codec: 'h264', shards: SHARDS }),
  ]), what) as [JsonObject, JsonObject];
  const first = rawFrame(evidence, reply, NEAR_END, what);
  if (typeof first === 'string') return [first];
  const receipt = reply['receipt'] as JsonObject;
  const failures = unlikeReference(reference, first, `${what}, its first draw`);
  const redrawn = isObject(receipt['fidelity']) ? receipt['fidelity']['redrawn'] : undefined;
  if (receipt['shards'] !== SHARDS || redrawn !== PAGE_FRAMES) failures.push(`${what} drew ${show(redrawn)} of its ${PAGE_FRAMES} frames a second time, in ${show(receipt['shards'])} shards`);
  const agreed = Array.isArray(receipt['frame_hashes']) ? receipt['frame_hashes'][NEAR_END] : undefined;
  if (agreed !== blake3(reference)) failures.push(`frame ${NEAR_END}'s two draws in ${what} agree on ${show(agreed)}, not on the fresh seek's picture`);
  return failures;
}

export const ODD_SECOND_DRAW = new RegExp(`frame ${NEAR_END} .*${apartInWords(apartOfBoxes([ODD_BOX])).replace(/[[\]()]/g, '\\$&')}`);

const FILM_FPS = 30;
const FILM_FRAMES = 3;

function threeFrames(guards: JsonObject[]): JsonObject {
  const box = (id: string, size: number[], pos: number[], role: string, order: string): JsonObject =>
    ({ id, kind: 'mark.box@1', name: `Box ${id}`, order, params: { size, paint: { fill: { role } } }, at: { pos } });
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [-1.5, 1, 8], target: [0, 0, 0], fov: 40 } },
    box('floor', [8, 0.1, 8], [0, -1.05, 0], 'muted', 'a1'),
    box('block', [2, 2, 2], [0, 0, 0], 'accent', 'a2'),
    ...guards,
  ];
  return {
    format: 1, profile: 'scene', title: 'Three frames', description: 'A #5607 acceptance fixture: a box on a floor, the camera moving across it over three frames.',
    size: [1280, 720], camera: 'cam', transport: { span: (FILM_FRAMES * FLICKS) / FILM_FPS, frame_rate: [FILM_FPS, 1] },
    requires: { modules: { scene3d: '^1', ...(guards.length ? GUARDS : {}) } },
    items: Object.fromEntries(items.map((item) => [item['id'], item])),
    channels: { cam_x: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: 0, value: -1.5, interp: 'linear' }, k1: { t: ((FILM_FRAMES - 1) * FLICKS) / FILM_FPS, value: 1.5, interp: 'linear' } } } },
  };
}

type Route = 'memory' | 'texture' | 'h264';
const ROUTES: Record<Route, { ask: JsonObject; out: string; work: JsonObject | null }> = {
  memory: { ask: { video: { codec: 'png_seq' }, readback: true }, out: 'frames', work: { draws: 3, frames_read_back: 3 } },
  texture: { ask: { video: { codec: 'png_seq' }, tool: SURFACE_TOOL, brief: { tools: [SURFACE_TOOL] }, purpose: 'draft' }, out: 'frames', work: { draws: 3, frames_read_back: 0 } },
  h264: { ask: { video: { codec: 'h264' } }, out: 'film.mp4', work: null },
};

const filmExport = (doc: string, route: Route, out: string, frames: [number, number] = [0, FILM_FRAMES], extra: JsonObject = {}): JsonObject =>
  ({ call: 'export', doc, out, frame_rate: [FILM_FPS, 1], range: span(...frames, FILM_FPS), ...ROUTES[route].ask, ...extra });

interface Delivered { hashes: JsonValue; pixels: string[]; redrawn: JsonValue }
function deliveredFilm(route: Route, reply: JsonObject, out: string, what: string): Delivered | string {
  if (reply['outcome'] !== 'exported' || !isObject(reply['receipt'])) return `${what} isn't exported: ${show(reply, 1200)}`;
  const receipt = reply['receipt'];
  const names = existsSync(out) && route !== 'h264' ? readdirSync(out).sort() : [];
  return {
    hashes: receipt['frame_hashes'] ?? null,
    pixels: names.map((name) => sha256(bgra(decodePng(readFileSync(join(out, name)))))),
    redrawn: isObject(receipt['fidelity']) ? receipt['fidelity']['redrawn'] ?? null : null,
  };
}

export function cleanFilm(route: Route, bin: string, dir: string): Delivered {
  if (process.platform !== 'darwin') blocked(`the record of failed native command buffers is Metal's, and this is ${process.platform}`);
  const { evidence, delivery } = folders(dir);
  const { out, work } = ROUTES[route];
  const what = `the clean film (${route})`;
  const [, reply] = runShow(bin, scenario(evidence, [present(DOC.b, threeFrames([])), filmExport(DOC.b, route, join(delivery, out))]), what) as [JsonObject, JsonObject];
  const film = deliveredFilm(route, reply, join(delivery, out), what);
  if (typeof film === 'string') throw Error(film);
  if (new Set(film.hashes as string[]).size !== FILM_FRAMES) throw Error(`${what}: its frames aren't ${FILM_FRAMES} different pictures: ${show(film.hashes)}`);
  const counted = isObject(reply['work']) ? reply['work'] : {};
  if (work && Object.entries(work).some(([key, count]) => counted[key] !== count)) throw Error(`${what}: the frames didn't take the route under test, ${show(work)}: ${show(counted)}`);
  return film;
}

export interface Failure { route: Route; frame: number; pass: 'first' | 'second'; at: 'draw' | 'hash' }
export const FAILURES: Record<Route, Failure[]> = {
  memory: [{ route: 'memory', frame: 1, pass: 'first', at: 'draw' }, { route: 'memory', frame: 2, pass: 'first', at: 'hash' }],
  texture: [{ route: 'texture', frame: 1, pass: 'first', at: 'draw' }, { route: 'texture', frame: 2, pass: 'first', at: 'hash' }],
  h264: [{ route: 'h264', frame: 1, pass: 'second', at: 'draw' }, { route: 'h264', frame: 2, pass: 'second', at: 'hash' }],
};
const bufferOf = (f: Failure): string => `test.failed_buffer@1 frame ${f.frame} ${f.pass} ${f.route === 'texture' ? 'texture' : 'bytes'} ${f.at}`;

function leftBehind(delivery: string, receipt: JsonObject, what: string): string[] {
  const left = readdirSync(delivery);
  return [
    ...(left.length ? [`${what} leaves ${show(left)} where it would have written its file`] : []),
    ...(receipt['receipt'] === undefined ? [] : [`${what} has a receipt: ${show(receipt, 600)}`]),
  ];
}

export function failedBuffer(failure: Failure, bin: string, dir: string, clean: Delivered, planted?: string): string[] {
  const { evidence, delivery } = folders(dir);
  const { route, frame, pass, at } = failure;
  const out = join(delivery, ROUTES[route].out);
  const cleanOut = join(dir, 'clean', ROUTES[route].out);
  const buffer = bufferOf(failure);
  const what = `the export (${route}) whose command buffer failed in frame ${frame}'s ${pass} ${at}`;
  const guard: JsonObject = { id: 'fault', kind: 'test.failed_buffer@1', name: 'Fault', order: 'a3', params: { frame, pass, at } };
  const [, stopped, receipt, , again] = runShow(bin, scenario(evidence, [
    present(DOC.a, threeFrames([guard])), filmExport(DOC.a, route, out), { call: 'receipt', out },
    present(DOC.b, threeFrames([])), filmExport(DOC.b, route, cleanOut),
  ], planted ? { planted } : {}), what) as [JsonObject, JsonObject, JsonObject, JsonObject, JsonObject];
  const failures = [...namesTheBuffer(stopped, frame, buffer, what), ...leftBehind(delivery, receipt, what)];
  const after = deliveredFilm(route, again, cleanOut, `the clean film in the same run as ${what}`);
  if (typeof after === 'string') failures.push(after);
  else if (JSON.stringify(after) !== JSON.stringify(clean)) failures.push(`the clean film in the same run as ${what} is ${JSON.stringify(after)}, not the clean control's ${JSON.stringify(clean)}`);
  return failures;
}

function namesTheBuffer(reply: JsonObject, frame: number, buffer: string, what: string): string[] {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const named = issues.some((i) => i['code'] === 'gpu_failed' && i['frame'] === frame && i['buffer'] === buffer && String(i['what']).includes(buffer));
  if (reply['outcome'] === 'stopped' && reply['code'] === 'gpu_failed' && reply['frame'] === frame && named) return [];
  return [`${what} answers ${String(reply['outcome'])} ${String(reply['code'] ?? '')}, not gpu_failed naming frame ${frame} and the buffer "${buffer}": ${show(reply, 900)}`];
}

const ODD_BOXES: Box[] = [[40, 60, 24, 24], [200, 20, 16, 8]];
const ODD_FRAME = 1;

export function drawsDifferently(thirdAgreesWith: 'first' | 'second', bin: string, dir: string, planted?: string): string[] {
  const { evidence, delivery } = folders(dir);
  const out = join(delivery, 'film.mp4');
  const what = `the export whose frame ${ODD_FRAME} draws differently the second time`;
  const drawnOnceBefore = thirdAgreesWith === 'second' ? [filmExport(DOC.a, 'memory', join(dir, 'before'), [ODD_FRAME, ODD_FRAME + 1])] : [];
  const keepsFirstDraw: JsonObject = thirdAgreesWith === 'second' ? { readback: true } : {};
  const replies = runShow(bin, scenario(evidence, [
    present(DOC.a, threeFrames(ODD_BOXES.map((box, i) => redraw(`odd${i}`, box, ODD_FRAME, `a${3 + i}`)))),
    ...drawnOnceBefore, filmExport(DOC.a, 'h264', out, [0, FILM_FRAMES], keepsFirstDraw), { call: 'receipt', out },
  ], planted ? { planted } : {}), what);
  const [reply, receipt] = replies.slice(-2) as [JsonObject, JsonObject];
  const failures = leftBehind(delivery, receipt, what);
  const issue = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject).find((i) => i['code'] === 'export.fidelity' && i['frame'] === ODD_FRAME) : undefined;
  if (reply['outcome'] !== 'stopped' || reply['code'] !== 'export.fidelity' || reply['frame'] !== ODD_FRAME || !issue) {
    return [...failures, `${what} answers ${String(reply['outcome'])} ${String(reply['code'] ?? '')}, not export.fidelity naming frame ${ODD_FRAME}: ${show(reply, 900)}`];
  }
  const expected = apartOfBoxes(ODD_BOXES);
  const differs = isObject(issue['differs']) ? issue['differs'] : {};
  if (differs['pixels'] !== expected.pixels) failures.push(`the refusal says ${show(differs['pixels'])} pixels differ, not ${expected.pixels}: ${show(issue)}`);
  if (show(differs['box']) !== show(expected.box)) failures.push(`the refusal says the box ${show(differs['box'])} holds them, not ${show(expected.box)}: ${show(issue)}`);
  if (issue['third'] !== thirdAgreesWith) failures.push(`the refusal says the third draw agrees with ${show(issue['third'])}, not the ${thirdAgreesWith}: ${show(issue)}`);
  return failures;
}
