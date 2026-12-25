import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { job, REPO, type World } from '../1922/helpers.ts';

export const IMPORT = join(REPO, 'packages', 'jobs', 'import');

export const BASE_TOOL_NAMES = [
  'lottie-import', 'urdf-import', 'table-import', 'tilemap-import', 'nrrd-import', 'sprites-import', 'midi-import',
  'vdb-convert', 'scene-import', 'molecule-import', 'palette-import', 'gcode-import', 'geo-import', 'geotiff-import',
];

const ANOTHER_DEFLATE = pathToFileURL(fileURLToPath(new URL('./deflate-with-an-empty-stored-block-first.mjs', import.meta.url))).href;

type FixtureFile = string | { base64: string };
interface Fixture { name: string; params: Record<string, unknown>; inputs: Record<string, FixtureFile | FixtureFile[]> }
interface Tool { tool: string; run: { dir: string; entry: string } }
interface Atlas { assets: string[]; png: Buffer; pixels: Buffer; size: string }

export async function importToolsListed(w: World): Promise<string[]> {
  const listed = await job(w, { op: 'list' });
  const kinds = Array.isArray(listed.value.kinds) ? (listed.value.kinds as { kind: string; tools?: { tool: string }[] }[]) : [];
  return (kinds.find((k) => k.kind === 'import')?.tools ?? []).map((t) => String(t.tool));
}

async function importRegistrations(): Promise<{ tools: Tool[]; fixtures: Fixture[] }> {
  const tools: Tool[] = [];
  const fixtures: Fixture[] = [];
  const record = {
    registerJobTool: async (kind: string, tool: Tool) => { if (kind === 'import') tools.push(tool); },
    registerJob: async (kind: string, d: { qualification?: { fixtures?: Fixture[] } }) => { if (kind === 'import') fixtures.push(...(d.qualification?.fixtures ?? [])); },
  };
  const deep = new Proxy(record, { get: (r, name) => (name === 'then' ? undefined : (r as Record<string | symbol, unknown>)[name] ?? (async () => undefined)) });
  await ((await import(pathToFileURL(join(IMPORT, 'index.ts')).href)) as { default: (d: unknown) => Promise<void> }).default(deep);
  return { tools, fixtures };
}

const base64Of = (file: FixtureFile): string => (typeof file === 'string' ? Buffer.from(file, 'utf8').toString('base64') : file.base64);

function atlasAssetsNamed(value: unknown, found = new Set<string>()): string[] {
  if (Array.isArray(value)) for (const v of value) atlasAssetsNamed(v, found);
  else if (typeof value === 'object' && value !== null) {
    const atlas = (value as { atlas?: { asset?: unknown } }).atlas;
    if (typeof atlas?.asset === 'string') found.add(atlas.asset);
    for (const v of Object.values(value)) atlasAssetsNamed(v, found);
  }
  return [...found].sort();
}

function pixelsOf(png: Buffer): { pixels: Buffer; size: string } {
  const idat: Buffer[] = [];
  let header = Buffer.alloc(0);
  for (let at = 8; at + 8 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IHDR') header = png.subarray(at + 8, at + 8 + length);
    if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  return { pixels: Buffer.concat([header, inflateSync(Buffer.concat(idat))]), size: `${header.readUInt32BE(0)} × ${header.readUInt32BE(4)} px` };
}

function atlasWritten(tool: Tool, fixture: Fixture, anotherDeflate: boolean): Atlas | string {
  const dir = join(IMPORT, tool.run.dir);
  const inputs = Object.fromEntries(Object.entries(fixture.inputs).map(([n, f]) => [n, Array.isArray(f) ? f.map(base64Of) : base64Of(f)]));
  const ran = spawnSync(process.execPath, [...(anotherDeflate ? ['--import', ANOTHER_DEFLATE] : []), join(dir, tool.run.entry)], {
    cwd: dir, input: JSON.stringify({ params: fixture.params, inputs }), encoding: 'utf8', maxBuffer: 1 << 30, timeout: 120_000, killSignal: 'SIGKILL', env: { PATH: '/usr/bin:/bin', HOME: dir },
  });
  const how = anotherDeflate ? 'with another deflate' : `with this Node's deflate (zlib ${process.versions.zlib})`;
  let answer: { outputs?: Record<string, string>; refused?: string };
  try { answer = JSON.parse(ran.stdout.trim().split('\n').pop() ?? ''); } catch { return `${tool.tool} at ${fixture.name} ${how} gave no answer: exit ${ran.status ?? ran.signal}, ${ran.stderr.slice(-800)}`; }
  if (!answer.outputs?.atlas || !answer.outputs.fragment) return `${tool.tool} at ${fixture.name} ${how} wrote no atlas and fragment: ${JSON.stringify(answer).slice(0, 800)}`;
  const png = Buffer.from(answer.outputs.atlas, 'base64');
  const assets = atlasAssetsNamed(JSON.parse(Buffer.from(answer.outputs.fragment, 'base64').toString('utf8')));
  if (!assets.length) return `${tool.tool} at ${fixture.name} ${how} wrote a fragment that names no atlas asset`;
  return { assets, png, ...pixelsOf(png) };
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export async function atlasHashChanges(toolName: string, fixtureNames: string[]): Promise<string[]> {
  const { tools, fixtures } = await importRegistrations();
  const named = tools.filter((t) => t.tool.startsWith(`${toolName}@`));
  if (named.length !== 1) return [`packages/jobs/import registers ${named.length} tools named ${toolName} for the kind import, not one: ${tools.map((t) => t.tool).join(', ')}`];
  const tool = named[0]!;
  return fixtureNames.flatMap((name) => {
    const fixture = fixtures.find((f) => f.name === name);
    if (!fixture) return [`the import kind's qualification has no fixture ${name}`];
    const own = atlasWritten(tool, fixture, false);
    const other = atlasWritten(tool, fixture, true);
    if (typeof own === 'string' || typeof other === 'string') return [own, other].filter((x): x is string => typeof x === 'string');
    if (!own.pixels.equals(other.pixels)) return [`${tool.tool} at ${name}: its atlas's pixels differ between this Node's deflate and another deflate`];
    if (own.assets.join() === other.assets.join()) return [];
    return [`${tool.tool} at ${name}: its fragment names the atlas asset ${own.assets.join(', ')} with this Node's deflate (zlib ${process.versions.zlib}) and ${other.assets.join(', ')} with another deflate, where its atlas PNG is ${own.png.equals(other.png) ? 'the same bytes' : `${sha256(own.png)} and ${sha256(other.png)}`} and its pixels, ${own.size}, are the same`];
  });
}
