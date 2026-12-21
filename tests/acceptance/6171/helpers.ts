import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { install, listKinds, NODE, REPO, said, tempDir, type Ran, type World } from '../1922/helpers.ts';

export const ASSET_TOOLS = join(REPO, 'packages/jobs/asset-tools');
export const BASE_COMMIT = '688ae8c4f2';
export const IMPOSTOR_FIXTURE = 'l-shape-4';
const IMPOSTOR_FIXTURE_FILE = join('fixtures', 'l-shape-4.impostor.json');
const L_SHAPE_4_PARAMS = { views: 4, size: 256, maps: ['base_color'] };

const ANOTHER_DEFLATE = [
  "import { syncBuiltinESMExports } from 'node:module';",
  "import zlib from 'node:zlib';",
  'const otherLevel = (o) => ({ ...(o ?? {}), level: o?.level === 1 ? 9 : 1 });',
  'const swap = (name, wrap) => Object.defineProperty(zlib, name, { value: wrap(zlib[name]) });',
  "for (const name of ['deflateSync', 'deflateRawSync', 'gzipSync']) swap(name, (f) => (b, o) => f(b, otherLevel(o)));",
  "for (const name of ['deflate', 'deflateRaw', 'gzip']) swap(name, (f) => (b, o, cb) => (typeof o === 'function' ? f(b, otherLevel(), o) : f(b, otherLevel(o), cb)));",
  "for (const name of ['createDeflate', 'createDeflateRaw', 'createGzip']) swap(name, (f) => (o) => f(otherLevel(o)));",
  'syncBuiltinESMExports();',
].join('\n');

export type Deflate = 'this node' | 'another deflate';
export interface Wrote { atlas: Buffer; receipt: string }
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function impostorAtLShape4(tools: string, deflate: Deflate): Wrote {
  const mesh = join(tools, 'mesh');
  const given = { params: L_SHAPE_4_PARAMS, inputs: { mesh: readFileSync(join(tools, 'fixtures', 'l-shape.glb')).toString('base64') }, out: tempDir() };
  const flags = deflate === 'another deflate' ? ['--import', `data:text/javascript,${encodeURIComponent(ANOTHER_DEFLATE)}`] : [];
  const stdout = execFileSync(NODE, [...flags, join(mesh, 'run-impostor.mjs')], { cwd: mesh, env: { PATH: '/usr/bin:/bin', HOME: mesh }, input: JSON.stringify(given), maxBuffer: 1 << 28 }).toString('utf8');
  const outputs = (JSON.parse(stdout) as { outputs?: Record<string, string> }).outputs;
  if (!outputs?.atlas || !outputs.receipt) throw Error(`BLOCKED: the impostor tool wrote no atlas and receipt: ${stdout.slice(0, 500)}`);
  return { atlas: Buffer.from(outputs.atlas, 'base64'), receipt: Buffer.from(outputs.receipt, 'base64').toString('utf8') };
}

function partsOf(png: Buffer): { ihdr: Buffer; inflated: Buffer } {
  const idat: Buffer[] = [];
  let ihdr = Buffer.alloc(0);
  for (let at = 8; at + 8 <= png.length; at += 12 + png.readUInt32BE(at)) {
    const data = png.subarray(at + 8, at + 8 + png.readUInt32BE(at));
    const type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IHDR') ihdr = data;
    if (type === 'IDAT') idat.push(data);
  }
  return { ihdr, inflated: inflateSync(Buffer.concat(idat)) };
}

export function pixelsOf(png: Buffer): { ihdr: string; inflated: string } {
  const { ihdr, inflated } = partsOf(png);
  return { ihdr: ihdr.toString('hex'), inflated: sha256(inflated) };
}

function chunk(type: string, data: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

export function deflatedElsewhere(png: Buffer): Buffer {
  const { ihdr, inflated } = partsOf(png);
  return Buffer.concat([png.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(inflated, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

export function sealed(folder: string): string {
  const path = join(folder, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  manifest.digest = packageDigest(folder);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return folder;
}

export function assetToolsAtBase(): string {
  const dir = tempDir();
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const tar = execFileSync('git', ['archive', '--format=tar', BASE_COMMIT, '--', 'packages/jobs/asset-tools'], { cwd: REPO, env, maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-f', '-', '-C', dir], { input: tar });
  return join(dir, 'packages/jobs/asset-tools');
}

export function assetToolsWithImpostorFixtureDeflatedElsewhere(): { folder: string; recorded: string; elsewhere: string } {
  const folder = join(tempDir(), 'asset-tools');
  cpSync(ASSET_TOOLS, folder, { recursive: true });
  const fixture = join(folder, IMPOSTOR_FIXTURE_FILE);
  const text = readFileSync(fixture, 'utf8');
  const recorded = (JSON.parse(text) as { atlas: string }).atlas;
  const elsewhere = sha256(deflatedElsewhere(impostorAtLShape4(folder, 'this node').atlas));
  writeFileSync(fixture, text.replace(recorded, elsewhere));
  return { folder: sealed(folder), recorded, elsewhere };
}

export function baseWithPixelEncoderInMeshAndSameVersions(): string {
  const folder = assetToolsAtBase();
  const meshPng = join(folder, 'mesh', 'png.mjs');
  const meshText = readFileSync(meshPng, 'utf8');
  writeFileSync(meshPng, `${readFileSync(join(folder, 'pixel', 'png.mjs'), 'utf8')}\n${meshText.slice(meshText.indexOf('export function decodeRgba'))}`);
  writeFileSync(join(folder, IMPOSTOR_FIXTURE_FILE), impostorAtLShape4(folder, 'this node').receipt);
  return sealed(folder);
}

export interface Judged { ran: Ran; unqualified: string[] }

export async function installAndListUnqualified(w: World, folder: string): Promise<Judged> {
  const ran = await install(w, folder);
  const manifest = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as { id: string; job_tools: { kind: string; tool: string }[] };
  const kinds = await listKinds(w);
  const listed = (kind: string, tool: string): boolean => ((kinds.find((k) => k.kind === kind)?.tools ?? []) as { tool: string; plugin: string }[]).some((t) => t.tool === tool && t.plugin === manifest.id);
  return { ran, unqualified: manifest.job_tools.filter((t) => !listed(t.kind, t.tool)).map((t) => `${t.tool} of ${t.kind}`) };
}

export async function mustInstallBase(w: World): Promise<void> {
  const ran = await install(w, assetToolsAtBase());
  if (ran.code !== 0) throw Error(`BLOCKED: the base commit's asset-tools didn't install: ${said(ran).slice(-1500)}`);
}
