import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { objEntries, writeGlb, type Json } from './fixtures.ts';
import { largestExtent, readGlb } from './gltf.ts';

export interface Answer { status: number; body: Json }
export type Forward = (body: Json, path?: string) => Promise<Answer>;
export type Route = (body: Json, forward: Forward) => Promise<Answer>;

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
const sideUris = (body: Json): string[] => (Array.isArray(body.params?.side) ? body.params.side.map(String) : []);
const sideBytes = (body: Json): Buffer[] => (Array.isArray(body.inputs?.side) ? body.inputs.side.map(fromB64) : []);

function resolvesParent(scratch: string): Route {
  return async (body, forward) => {
    const folder = join(scratch, 'resolve', 'source');
    const read = sideUris(body).map((uri, i) => {
      if (uri.startsWith('file:') || isAbsolute(uri)) return sideBytes(body)[i]!;
      const path = resolve(folder, decodeURIComponent(uri));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, sideBytes(body)[i]!);
      return readFileSync(path);
    });
    return forward({ ...body, inputs: { ...body.inputs, side: read.map((b) => b.toString('base64')) } });
  };
}

function textureOutOfKey(): Route {
  const cache = new Map<string, Answer>();
  return async (body, forward) => {
    const key = sha256(fromB64(body.inputs?.file));
    const hit = cache.get(key);
    if (hit) return hit;
    const answer = await forward(body);
    if (answer.status === 200) cache.set(key, answer);
    return answer;
  };
}

export function scaledGlb(bytes: Buffer, factor: number): Buffer {
  const g = readGlb(bytes);
  const scene = g.json.scenes[g.json.scene ?? 0];
  g.json.nodes.push({ name: 'rescaled', scale: [factor, factor, factor], children: scene.nodes });
  scene.nodes = [g.json.nodes.length - 1];
  return writeGlb(g.json, Buffer.from(g.bin));
}

function rescalesSilently(): Route {
  return async (body, forward) => {
    const size = Number(body.params?.expect?.size);
    const { expect: _expect, units: _units, ...params } = body.params ?? {};
    const answer = await forward({ ...body, params });
    if (answer.status !== 200 || !(size > 0)) return answer;
    const mesh = fromB64(answer.body.outputs?.mesh);
    const rescaled = scaledGlb(mesh, size / largestExtent(readGlb(mesh)));
    return { status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, mesh: rescaled.toString('base64') } } };
  };
}

export function readingWithoutCurve(): Route {
  return async (body, forward) => {
    const answer = await forward(body);
    if (answer.status !== 200 || body.params?.from !== 'obj') return answer;
    const uris = sideUris(body);
    const sides = sideBytes(body);
    const entries = objEntries(fromB64(body.inputs?.file).toString('utf8'), (name) => sides[uris.indexOf(name)]?.toString('utf8'));
    let receipt: Json = {};
    try { receipt = JSON.parse(fromB64(answer.body.outputs?.receipt).toString('utf8')) as Json; } catch { receipt = {}; }
    const contents = entries.filter((e) => e.kind !== 'curve').map((e) => ({ path: e.path, kind: e.kind, state: 'kept', why: '' }));
    const written = Buffer.from(JSON.stringify({ ...receipt, contents }));
    return { status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, receipt: written.toString('base64') } } };
  };
}

const ours = (sources: Set<string>, route: Route): Route => async (body, forward) =>
  (sources.has(sha256(fromB64(body.inputs?.file))) ? route(body, forward) : forward(body));

export function twinRoutes(plant: string, sources: Set<string>, scratch: string): Record<string, Route> {
  switch (plant) {
    case '': return {};
    case 'resolves-parent': return { '/gltf-decode': ours(sources, resolvesParent(scratch)) };
    case 'texture-out-of-key': return { '/gltf-decode': ours(sources, textureOutOfKey()) };
    case 'rescales-silently': return { '/mesh-import': ours(sources, rescalesSilently()) };
    case 'reading-without-curve': return { '/mesh-import': ours(sources, readingWithoutCurve()) };
    default: throw Error(`PLANT_1985=${plant} names no planted twin: resolves-parent, texture-out-of-key, rescales-silently or reading-without-curve`);
  }
}
