import { readGlb, readTiff16, rgbPng, withImageReplaced, type Json } from './fixtures.ts';

export interface Answer { status: number; body: Json }
export type Forward = (body: Json) => Promise<Answer>;
export type Route = (body: Json, forward: Forward) => Promise<Answer>;

const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
const sideFiles = (body: Json): Map<string, Buffer> => new Map((Array.isArray(body.params?.side) ? body.params.side : []).map((uri: unknown, i: number) => [String(uri), fromB64(body.inputs?.side?.[i])]));
const withMesh = (answer: Answer, mesh: Buffer): Answer => ({ status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, mesh: mesh.toString('base64') } } });

function sourceImage(image: Json | undefined, side: Map<string, Buffer>): Buffer | undefined {
  const uri = String(image?.uri ?? '');
  return uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : side.get(uri);
}

function sourceGltf(body: Json): Json | undefined {
  try { return JSON.parse(fromB64(body.inputs?.file).toString('utf8')) as Json; } catch { return undefined; }
}

export const readsTheFallback: Route = async (body, forward) => {
  const answer = await forward(body);
  const source = sourceGltf(body);
  if (answer.status !== 200 || !source) return answer;
  const side = sideFiles(body);
  let mesh = fromB64(answer.body.outputs?.mesh);
  ((source.textures ?? []) as Json[]).forEach((texture, t) => {
    const extended = texture.extensions?.EXT_texture_webp ?? texture.extensions?.EXT_texture_avif;
    const fallback = typeof texture.source === 'number' ? sourceImage(source.images?.[texture.source], side) : undefined;
    const written = readGlb(mesh).json.textures?.[t]?.source;
    if (extended && fallback && typeof written === 'number') mesh = withImageReplaced(readGlb(mesh), written, fallback);
  });
  return withMesh(answer, mesh);
};

export const truncatesTo8Bits: Route = async (body, forward) => {
  const answer = await forward(body);
  if (answer.status !== 200) return answer;
  let mesh = fromB64(answer.body.outputs?.mesh);
  for (const [uri, bytes] of sideFiles(body)) {
    const tiff = readTiff16(bytes);
    const written = ((readGlb(mesh).json.images ?? []) as Json[]).findIndex((image) => image.name === uri || image.uri === uri);
    if (tiff && written >= 0) mesh = withImageReplaced(readGlb(mesh), written, rgbPng(tiff.width, tiff.height, tiff.samples.map((v) => v >> 8)));
  }
  return withMesh(answer, mesh);
};

export const PLANTED: Record<string, Route> = { '/gltf-decode': readsTheFallback, '/fbx-convert': truncatesTo8Bits };
