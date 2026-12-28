import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, TIMEOUT, arr, bgra, blake3, blocked, decodePng, hex64, int, isObject, none, obj, present, presented, repliesOf, scenario, show, start, str,
  useShow, useTemp, type JsonObject,
} from '../501/helpers.ts';

const AC3 = 'AC3 #5511.9eb43c1f';
const BUILD = 'full,test-export-guards,test-encode-tools';
const SURFACE_TOOL = 'test-frames@1.0.0';
const SIZE: [number, number] = [1280, 720];
const FRAME_FLICKS = 705_600_000 / 30;
const FRAMES = 3;
const FAULTED = 1;
const FAULT_KIND = 'test.validation_error@1';

const shows = useShow([BUILD]);
const temp = useTemp();

type Route = 'direct' | 'exr' | 'hdr';
const DRAW: Record<Route, string> = { direct: 'texture', exr: 'layers', hdr: 'layers' };

interface Handed { frame: number; blake3: string }
interface Run { replies: JsonObject[]; stderr: string }

function box(id: string, size: [number, number, number], pos: [number, number, number], role: string, order: string): JsonObject {
  return { id, kind: 'mark.box@1', name: `Box ${id}`, order, params: { size, paint: { fill: { role } } }, at: { pos } };
}

function film(withFault: boolean): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera cam', order: 'a0', params: { projection: 'perspective', position: [-3, 3, 9], target: [0, 1, 0], fov: 45 } },
    box('floor', [14, 0.1, 14], [0, -0.05, 0], 'muted', 'a1'),
    box('left', [1.5, 2, 1.5], [-2.5, 1, 0], 'ink', 'a2'),
    box('middle', [1.5, 3, 1.5], [0, 1.5, -1], 'accent', 'a3'),
    box('right', [1.5, 1.2, 1.5], [2.5, 0.6, 0.5], 'ink', 'a4'),
    ...(withFault ? [{ id: 'fault', kind: FAULT_KIND, name: 'Fault', order: 'a5', params: { frame: FAULTED } }] : []),
  ];
  return {
    format: 1, id: 'recovery-5511', profile: 'film', title: 'Three frames of a panning camera',
    description: 'A #5511 fixture: a 1280 × 720 3D film of three frames whose camera pans past four boxes, every frame a different picture.',
    size: SIZE, camera: 'cam',
    requires: { modules: withFault ? { scene3d: '^1', 'test.guards': '^1' } : { scene3d: '^1' } },
    transport: { span: FRAMES * FRAME_FLICKS, frame_rate: [30, 1] },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    channels: { pan: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: 0, value: -3, interp: 'linear' }, k1: { t: 2 * FRAME_FLICKS, value: 3, interp: 'linear' } } } },
  };
}

function exportCall(route: Route, out: string): JsonObject {
  const video: Record<Route, JsonObject> = {
    direct: { video: { codec: 'png_seq' }, tool: SURFACE_TOOL, brief: { tools: [SURFACE_TOOL] }, purpose: 'draft' },
    exr: { video: { codec: 'exr' } },
    hdr: { video: { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 } },
  };
  return { call: 'export', doc: DOC.a, out, ...video[route] };
}

const decodeCall = (path: string, out: string): JsonObject => ({ call: 'media_decode', path, out, format: 'rgba32f', frames: [0, 1, 2] });

function outOf(route: Route, dir: string, tag: string): string {
  return join(dir, route === 'hdr' ? `${tag}.mp4` : tag);
}

function runScenario(calls: JsonObject[], evidence: string, what: string): Run {
  const sc = scenario(evidence, calls);
  const ran = start(shows.bin(BUILD), sc);
  return { replies: repliesOf(ran, sc, what), stderr: ran.stderr };
}

function blockedReason(reply: JsonObject): string | null {
  const code = reply['code'];
  if (reply['outcome'] === 'blocked') return `the export answers blocked: ${show(reply, 600)}`;
  if (code === 'gpu_unavailable' || code === 'unsupported_platform') return `no GPU adapter draws the film here: ${show(reply, 600)}`;
  if (code === 'no_encode_tool' || (code === 'export.color_unsupported' && reply['field'] === 'tool')) return `the required encoder is missing here: ${show(reply, 600)}`;
  return null;
}

function handedOf(reply: JsonObject, what: string): Handed[] {
  return arr(reply['handed'], `${what}: handed`).map((row, i) => {
    const o = obj(row, `${what}: handed[${i}]`);
    return { frame: int(o['frame'], `${what}: handed[${i}].frame`), blake3: hex64(o['blake3'], `${what}: handed[${i}].blake3`) };
  });
}

function raisedErrors(stderr: string): string[] {
  return stderr.split(/^(?=deep-gpu: )/m).filter((chunk) => chunk.startsWith('deep-gpu: the device raised a '));
}

function routeFailures(route: Route, reply: JsonObject, what: string): string[] {
  if (route !== 'direct') return [];
  const receipt = obj(reply['receipt'], `${what}: receipt`);
  const work = obj(reply['work'], `${what}: work`);
  const out: string[] = [];
  if (receipt['handoff'] !== 'surface') out.push(`${what}: receipt.handoff reads ${show(receipt['handoff'] ?? null)}, not surface`);
  if (work['draws'] !== FRAMES) out.push(`${what}: work.draws reads ${show(work['draws'] ?? null)}, not ${FRAMES}`);
  if (work['frames_read_back'] !== 0) out.push(`${what}: work.frames_read_back reads ${show(work['frames_read_back'] ?? null)}, not 0, so the frames came through memory`);
  return out;
}

function filesIn(dir: string): string[] {
  return existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir).sort() : [];
}

const frameName = (k: number, ext: string): string => `${String(k).padStart(6, '0')}.${ext}`;

function writtenFailures(route: Route, out: string, control: Handed[], what: string): string[] {
  if (route === 'hdr') return existsSync(out) && statSync(out).isFile() && statSync(out).size > 0 ? [] : [`${what}: no delivery file at its out`];
  const ext = route === 'direct' ? 'png' : 'exr';
  const want = control.map((h) => frameName(h.frame, ext));
  const names = filesIn(out);
  if (JSON.stringify(names) !== JSON.stringify(want)) return [`${what}: its out folder holds ${show(names)}, not ${show(want)}`];
  return control.flatMap((h) => {
    const bytes = readFileSync(join(out, frameName(h.frame, ext)));
    const picture = route === 'direct' ? decodePng(bytes) : null;
    if (picture && (picture.width !== SIZE[0] || picture.height !== SIZE[1])) return [`${what}: ${frameName(h.frame, ext)} is ${picture.width} × ${picture.height}, not ${SIZE.join(' × ')}`];
    const hash = blake3(picture ? bgra(picture) : bytes);
    return hash === h.blake3 ? [] : [`${what}: ${frameName(h.frame, ext)} hashes ${hash}, the control's frame ${h.frame} ${h.blake3}`];
  });
}

interface Decoded { frames: Float32Array[]; size: [number, number] }

function decodedOf(reply: JsonObject, out: string, what: string): Decoded {
  const streams = arr(obj(reply['decoded'], `${what}: decoded`)['streams'], `${what}: decoded.streams`);
  const video = streams.find((s) => isObject(s) && s['type'] === 'video');
  const v = obj(video, `${what}: the decoded video stream`);
  const size = arr(v['size'], `${what}: size`).map((n, i) => int(n, `${what}: size[${i}]`)) as [number, number];
  const frames = arr(v['frames'], `${what}: frames`).map((f, i) => {
    const bytes = readFileSync(join(out, str(obj(f, `${what}: frames[${i}]`)['file'], `${what}: frames[${i}].file`)));
    return new Float32Array(new Uint8Array(bytes).buffer);
  });
  return { frames, size };
}

function meanDifference(a: Float32Array, b: Float32Array | [number, number, number]): number {
  let sum = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < pixels; i++) for (let c = 0; c < 3; c++) sum += Math.abs(a[i * 4 + c]! - (b instanceof Float32Array ? b[i * 4 + c]! : b[c]!));
  return sum / (pixels * 3);
}

function decodedFailures(fresh: Decoded, control: Decoded, what: string): string[] {
  if (fresh.frames.length !== FRAMES || control.frames.length !== FRAMES) return [`${what}: decoded ${fresh.frames.length} frames of the delivery and ${control.frames.length} of the control's, not ${FRAMES} each`];
  if (JSON.stringify(fresh.size) !== JSON.stringify(SIZE)) return [`${what}: the delivery decodes at ${fresh.size.join(' × ')}, not ${SIZE.join(' × ')}`];
  return fresh.frames.flatMap((picture, k) => {
    const own = meanDifference(picture, control.frames[k]!);
    const others = control.frames.map((c, j) => (j === k ? Infinity : meanDifference(picture, c)));
    const magenta = meanDifference(picture, [1, 0, 1]);
    const nearest = Math.min(...others);
    return own < nearest && own < magenta ? [] : [`${what}: decoded frame ${k} differs from the control's frame ${k} by ${own.toFixed(5)}, from its nearest other frame by ${nearest.toFixed(5)} and from magenta by ${magenta.toFixed(5)}`];
  });
}

interface Control { handed: Handed[]; receipt: JsonObject; decoded: Decoded | null }

function cleanControl(route: Route, what: string): Control {
  const dir = temp();
  const out = outOf(route, dir, 'control');
  const decodeOut = join(dir, 'control-decoded');
  const calls = [present(DOC.a, film(false)), exportCall(route, out), ...(route === 'hdr' ? [decodeCall(out, decodeOut)] : [])];
  const { replies } = runScenario(calls, join(dir, 'evidence'), what);
  presented(replies[0]!, `${what}: the clean film`);
  const reply = replies[1]!;
  const why = blockedReason(reply);
  if (why) blocked(`${what}: ${why}`);
  expect(reply['outcome'], `${what} is exported: ${show(reply, 1500)}`).toBe('exported');
  none(routeFailures(route, reply, what), `${what} takes its route`);
  const handed = handedOf(reply, what);
  expect(handed.map((h) => h.frame), `${what}: frames 0, 1 and 2 reached the writer, in order`).toEqual([0, 1, 2]);
  expect(new Set(handed.map((h) => h.blake3)).size, `${what}: the three frames are three different pictures`).toBe(FRAMES);
  return { handed, receipt: obj(reply['receipt'], `${what}: receipt`), decoded: route === 'hdr' ? decodedOf(replies[2]!, decodeOut, `${what}: its decode`) : null };
}

function recoveryFailures(route: Route, control: Control): string[] {
  const what = `the ${route} route`;
  const dir = temp();
  const out = outOf(route, dir, 'film');
  const decodeOut = join(dir, 'fresh-decoded');
  const calls = [
    present(DOC.a, film(true)),
    exportCall(route, out),
    { ...present(DOC.a, film(false)), removes: ['fault'] },
    exportCall(route, out),
    ...(route === 'hdr' ? [decodeCall(out, decodeOut)] : []),
  ];
  const { replies, stderr } = runScenario(calls, join(dir, 'evidence'), `${what}: the faulted export, then a fresh clean export`);
  presented(replies[0]!, `${what}: the film with the fault on frame ${FAULTED}`);
  presented(replies[2]!, `${what}: the revision that removes the fault`);
  const faulted = replies[1]!;
  const fresh = replies[3]!;
  const failures: string[] = [];
  if (faulted['outcome'] === 'exported' || faulted['code'] !== 'validation' || faulted['frame'] !== FAULTED) {
    failures.push(`${what}: the faulted export answers outcome ${show(faulted['outcome'] ?? null)}, code ${show(faulted['code'] ?? null)}, frame ${show(faulted['frame'] ?? null)}, not a validation failure at frame ${FAULTED}: ${show(faulted, 800)}`);
  }
  const label = `${FAULT_KIND} frame ${FAULTED} ${DRAW[route]}`;
  const raised = raisedErrors(stderr);
  if (!raised.some((e) => e.startsWith('deep-gpu: the device raised a validation error: ') && e.includes(label))) {
    failures.push(`${what}: no device validation error on stderr quotes ${label}; raised: ${show(raised.map((e) => e.slice(0, 300)))}`);
  }
  for (const e of raised.filter((e) => !e.includes(label))) failures.push(`${what}: the device raised an error other than the injected one: ${e.slice(0, 400)}`);
  if (fresh['outcome'] !== 'exported') return [...failures, `${what}: the fresh clean export after the failed draw is not exported: ${show(fresh, 1500)}`];
  failures.push(...routeFailures(route, fresh, `${what}: the fresh clean export`));
  const handed = handedOf(fresh, `${what}: the fresh clean export`);
  if (JSON.stringify(handed) !== JSON.stringify(control.handed)) {
    failures.push(`${what}: the fresh clean export handed ${JSON.stringify(handed)}, the clean control ${JSON.stringify(control.handed)}`);
  }
  if (route !== 'exr') {
    const hashes = obj(fresh['receipt'], `${what}: the fresh clean export's receipt`)['frame_hashes'];
    if (JSON.stringify(hashes) !== JSON.stringify(control.receipt['frame_hashes'])) {
      failures.push(`${what}: the fresh clean export's receipt.frame_hashes ${show(hashes ?? null)} are not the clean control's ${show(control.receipt['frame_hashes'] ?? null)}`);
    }
  }
  failures.push(...writtenFailures(route, out, control.handed, `${what}: the fresh clean export`));
  if (route === 'hdr') failures.push(...decodedFailures(decodedOf(replies[4]!, decodeOut, `${what}: the fresh delivery's decode`), control.decoded!, `${what}: the fresh clean export`));
  return failures;
}

function onMacOs(route: Route): void {
  if (process.platform !== 'darwin') blocked(`the ${route} route's encoder is macOS's (${route === 'direct' ? SURFACE_TOOL : 'VideoToolbox'}), and this is ${process.platform}`);
}

describe(`${AC3} a fresh clean export on the same device after an injected validation error matches the route's clean control`, () => {
  it(`${AC3} direct video: after the bare texture draw of frame 1 raises a validation error, a fresh clean export in the same process hands the encode tool the clean control's three frames and writes their PNGs`, () => {
    onMacOs('direct');
    const control = cleanControl('direct', 'the direct route\'s clean control');
    none(recoveryFailures('direct', control), 'the direct route after the injected validation error');
  }, TIMEOUT);

  it(`${AC3} EXR: after the layer draw of frame 1 raises a validation error, a fresh clean export in the same process writes the clean control's three frame files`, () => {
    const control = cleanControl('exr', 'the exr route\'s clean control');
    none(recoveryFailures('exr', control), 'the exr route after the injected validation error');
  }, TIMEOUT);

  it(`${AC3} HDR video: after the layer draw of frame 1 raises a validation error, a fresh clean export in the same process hands the wide encoder the clean control's three frames and its delivery decodes as the control's`, () => {
    onMacOs('hdr');
    const control = cleanControl('hdr', 'the hdr route\'s clean control');
    none(recoveryFailures('hdr', control), 'the hdr route after the injected validation error');
  }, TIMEOUT);
});
