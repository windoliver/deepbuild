import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, TIMEOUT, arr, blocked, filesUnder, hex64, int, isObject, obj, present, presented, repliesOf, scenario, show, start, str, useShow, useTemp, type JsonObject,
} from '../501/helpers.ts';

const AC3 = 'AC3 #5511.9eb43c1f';
const BUILD = 'full,test-export-guards,test-encode-tools';
const SURFACE_TOOL = 'test-frames@1.0.0';
const FAULT_ITEM = 'fault';
const FAULT_FRAME = 1;
const FRAMES = [0, 1, 2];
const FPS = 30;
const FRAME_FLICKS = 705_600_000 / FPS;

type Route = 'direct' | 'exr' | 'hdr';
interface RouteSpec { name: string; draw: string; out: string; ask: JsonObject; macOnly: boolean }
const ROUTES: Record<Route, RouteSpec> = {
  direct: { name: 'direct video', draw: 'texture', out: 'frames', ask: { video: { codec: 'png_seq' }, tool: SURFACE_TOOL, brief: { tools: [SURFACE_TOOL] }, purpose: 'draft' }, macOnly: true },
  exr: { name: 'EXR', draw: 'layers', out: 'exr', ask: { video: { codec: 'exr' } }, macOnly: false },
  hdr: { name: 'HDR video', draw: 'layers', out: 'film.mp4', ask: { video: { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 } }, macOnly: true },
};
const BARE_TEXTURE_ROUTE: JsonObject = { handoff: 'surface', draws: FRAMES.length, frames_read_back: 0 };

const shows = useShow([BUILD]);
const temp = useTemp();

function box(id: string, size: number[], pos: number[], role: string, order: string): JsonObject {
  return { id, kind: 'mark.box@1', name: `Box ${id}`, order, params: { size, paint: { fill: { role } } }, at: { pos } };
}

function threeFrameFilm(withFault: boolean): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 2, 7], target: [0, 0.5, 0], fov: 40 } },
    box('floor', [8, 0.1, 8], [0, -0.05, 0], 'muted', 'a1'),
    box('cube', [1.2, 1.2, 1.2], [-0.8, 0.6, 0], 'accent', 'a2'),
    box('post', [0.4, 2, 0.4], [1.2, 1, -0.6], 'ink', 'a3'),
  ];
  if (withFault) items.push({ id: FAULT_ITEM, kind: 'test.validation_error@1', name: 'Test fault', order: 'a4', params: { frame: FAULT_FRAME } });
  return {
    format: 1, id: 'fresh-after-fault-5511', profile: 'film', title: 'Three frames past a cube and a post',
    description: 'A 1280 × 720 3D film of three frames at 30 fps, the camera moving sideways past a cube and a post.',
    size: [1280, 720], camera: 'cam',
    requires: { modules: withFault ? { scene3d: '^1', 'test.guards': '^1' } : { scene3d: '^1' } },
    transport: { span: FRAMES.length * FRAME_FLICKS, frame_rate: [FPS, 1] },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    channels: { cam_x: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: 0, value: -1.5, interp: 'linear' }, k1: { t: 2 * FRAME_FLICKS, value: 1.5, interp: 'linear' } } } },
  };
}

const exportCall = (route: Route, out: string): JsonObject => ({ call: 'export', doc: DOC.a, out, ...ROUTES[route].ask });
const decodeCalls = (route: Route, out: string, dir: string): JsonObject[] =>
  (route === 'hdr' ? [{ call: 'media_decode', path: out, out: join(dir, 'decoded'), format: 'rgba32f', frames: FRAMES }] : []);

function inOneDeepShowProcess(calls: JsonObject[], what: string): { replies: JsonObject[]; stderr: string } {
  const sc = scenario(temp(), calls);
  const ran = start(shows.bin(BUILD), sc);
  return { replies: repliesOf(ran, sc, what), stderr: ran.stderr };
}

function blockedWithoutAdapterOrEncoder(reply: JsonObject, what: string): void {
  if (reply['outcome'] === 'blocked' || ['gpu_unavailable', 'unsupported_platform', 'no_encode_tool'].includes(String(reply['code']))) {
    blocked(`${what}: this machine has no adapter or no required encoder for it: ${show(reply, 800)}`);
  }
}

interface Handed { frame: number; blake3: string }
interface Seen { handed: Handed[]; written: [string, string][]; route: JsonObject }

function handedRows(reply: JsonObject, what: string): Handed[] {
  return arr(reply['handed'], `${what}: handed`).map((row, i) => {
    const r = obj(row, `${what}: handed[${i}]`);
    return { frame: int(r['frame'], `${what}: handed[${i}].frame`), blake3: hex64(r['blake3'], `${what}: handed[${i}].blake3`) };
  });
}

function decodedFrames(decoded: JsonObject | undefined, what: string): [string, string][] {
  const streams = arr(obj(decoded?.['decoded'], `${what}: media_decode's decoded, in ${show(decoded ?? null, 800)}`)['streams'], `${what}: decoded.streams`);
  const video = obj(streams.find((s) => isObject(s) && s['type'] === 'video'), `${what}: the decoded video stream`);
  return arr(video['frames'], `${what}: the decoded video frames`).map((f, k) => [`decoded frame ${k}`, str(obj(f, `${what}: decoded frame ${k}`)['planes'], `${what}: decoded frame ${k}'s planes SHA-256`)]);
}

function writtenOutput(route: Route, out: string, decoded: JsonObject | undefined, what: string): [string, string][] {
  if (route !== 'hdr') return filesUnder(out);
  expect(existsSync(out), `${what}: the delivery is at its out`).toBe(true);
  return decodedFrames(decoded, what);
}

function routeTaken(route: Route, reply: JsonObject, what: string): JsonObject {
  if (route !== 'direct') return {};
  const work = obj(reply['work'], `${what}: work`);
  return { handoff: obj(reply['receipt'], `${what}: receipt`)['handoff'] ?? null, draws: work['draws'] ?? null, frames_read_back: work['frames_read_back'] ?? null };
}

function exportedAs(route: Route, reply: JsonObject, out: string, decoded: JsonObject | undefined, what: string): Seen {
  expect(reply['outcome'], `${what} is exported: ${show(reply, 1500)}`).toBe('exported');
  return { handed: handedRows(reply, what), written: writtenOutput(route, out, decoded, what), route: routeTaken(route, reply, what) };
}

function cleanControl(route: Route): Seen {
  const r = ROUTES[route];
  const what = `the ${r.name} clean control, in a deep-show process of its own`;
  const dir = temp();
  const out = join(dir, r.out);
  const { replies: [shown, exported, decoded] } = inOneDeepShowProcess([present(DOC.a, threeFrameFilm(false)), exportCall(route, out), ...decodeCalls(route, out, dir)], what);
  presented(shown!, `${what}: the clean film`);
  blockedWithoutAdapterOrEncoder(exported!, what);
  const seen = exportedAs(route, exported!, out, decoded, what);
  expect(seen.handed.map((h) => h.frame), `${what} hands frames 0, 1 and 2 to the ${r.name} writer`).toEqual(FRAMES);
  expect(new Set(seen.handed.map((h) => h.blake3)).size, `${what}'s three frames are three distinguishable pictures: ${show(seen.handed as unknown as JsonObject[])}`).toBe(FRAMES.length);
  expect(seen.written.length, `${what} writes one output frame per frame: ${show(seen.written)}`).toBe(FRAMES.length);
  if (route === 'direct') expect(seen.route, `${what} takes the bare texture route`).toEqual(BARE_TEXTURE_ROUTE);
  return seen;
}

function deviceErrorsOnStderr(stderr: string, label: string): string[] {
  return stderr.split('deep-gpu: ').slice(1).flatMap((chunk) => {
    const raised = /^the device raised a (\S+) error: /.exec(chunk);
    if (raised) return [chunk.includes(label) ? `a ${raised[1]} error quoting ${label}` : `a ${raised[1]} error: ${chunk.slice(raised[0].length, raised[0].length + 400)}`];
    return /^\d+ device errors suppressed/.test(chunk) ? [chunk.split('\n')[0]!] : [];
  });
}

function freshExportAfterTheFault(route: Route): Seen {
  const r = ROUTES[route];
  const what = `the deep-show process with the ${r.name} fault`;
  const dir = temp();
  const out = join(dir, r.out);
  const label = `test.validation_error@1 frame ${FAULT_FRAME} ${r.draw}`;
  const { replies: [shownFault, faulted, shownClean, fresh, decoded], stderr } = inOneDeepShowProcess([
    present(DOC.a, threeFrameFilm(true)),
    exportCall(route, out),
    { ...present(DOC.a, threeFrameFilm(false)), removes: [FAULT_ITEM] },
    exportCall(route, out),
    ...decodeCalls(route, out, dir),
  ], what);
  presented(shownFault!, `${what}: the film holding test.validation_error@1 at frame ${FAULT_FRAME}`);
  blockedWithoutAdapterOrEncoder(faulted!, `${what}: the export with the fault`);
  expect({ exported: faulted!['outcome'] === 'exported', code: faulted!['code'] ?? null, frame: faulted!['frame'] ?? null },
    `${what}: the export with the fault reports validation at frame ${FAULT_FRAME}, or no injected error came before the fresh export: ${show(faulted, 1500)}`).toEqual({ exported: false, code: 'validation', frame: FAULT_FRAME });
  presented(shownClean!, `${what}: the clean film as the next revision, naming the removed fault`);
  expect(deviceErrorsOnStderr(stderr, label), `${what}: the device raised one error in the whole process, the planted validation error on the ${r.draw} draw of frame ${FAULT_FRAME}, and the fresh export raised none`).toEqual([`a validation error quoting ${label}`]);
  return exportedAs(route, fresh!, out, decoded, `${what}: the fresh clean export to the same out`);
}

function freshExportMatchesControl(route: Route): void {
  if (ROUTES[route].macOnly && process.platform !== 'darwin') blocked(`the ${ROUTES[route].name} route runs on macOS only, and this is ${process.platform}`);
  const control = cleanControl(route);
  const fresh = freshExportAfterTheFault(route);
  const name = ROUTES[route].name;
  expect(fresh.route, `the fresh ${name} export takes the control's route, drawing every frame itself`).toEqual(control.route);
  expect(fresh.handed, `the fresh ${name} export hands the writer the control's frames, frame ${FAULT_FRAME} included`).toEqual(control.handed);
  expect(fresh.written, `the fresh ${name} export's output holds the control's frames`).toEqual(control.written);
}

describe(`${AC3} a fresh clean export on the same device after an injected validation error matches that route's clean control`, () => {
  it(`${AC3} direct video: after the bare texture draw of frame 1 raised a validation error, a fresh draft of the clean film in the same process hands test-frames and writes the clean control's three frames, drawing all three itself`, () => {
    freshExportMatchesControl('direct');
  }, TIMEOUT);

  it(`${AC3} EXR: after the 3D layer draw of frame 1 raised a validation error, a fresh EXR export of the clean film in the same process writes the clean control's three frame files`, () => {
    freshExportMatchesControl('exr');
  }, TIMEOUT);

  it(`${AC3} HDR video: after the 3D layer draw of frame 1 raised a validation error, a fresh 10-bit PQ export of the clean film in the same process hands the wide encoder the clean control's three frames and its delivery decodes to the control's`, () => {
    freshExportMatchesControl('hdr');
  }, TIMEOUT);
});
