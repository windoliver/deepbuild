import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  drawn: 'AC1 #6113',
  noNotice: 'AC2 #6113',
  stillSkipped: 'AC3 #6113',
} as const;

export const STORYBOOK = 'packs/examples/storybook-castle.json';
export const STORYBOOK_LOOK = 'packs/examples/storybook-castle.look.json';
export const AT = '6s';
export const SIZE: [number, number] = [1280, 800];
export const TRAIL_PX = 200;
export const PARTICLES = 'particles@1';
export const MISSPELT_PARTICLES = 'particle@1';
export const UNKNOWN_KIND = 'test.cube@1';
export const CUBE = 'cube';
export const T = 60 * 60_000;

const SESSION = 'sess-6113';
const DOC_IDS = ['01JB61130A0000000000000001', '01JB61130B0000000000000002', '01JB61130C0000000000000003'];

export const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 1500);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

export function requireMetal(): void {
  if (process.platform !== 'darwin') blocked(`the app draws a 3D document's picture on macOS's Metal device, and this is ${process.platform}`);
}

const made: string[] = [];
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-6113-'));
  made.push(dir);
  return dir;
}

export function useDeepShow(): () => string {
  let bin = '';
  let error = '';
  beforeAll(() => {
    const args = ['build', '--locked', '--bin', 'deep-show'];
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (run.status !== 0) { error = `cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-2000)}`; return; }
    bin = join(scratch(), 'deep-show');
    copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), bin);
  }, T);
  return () => {
    if (error) blocked(error);
    return bin;
  };
}

export interface Castle { doc: JsonObject; look: Buffer }

export function storybook(): Castle {
  expect(existsSync(join(REPO, STORYBOOK)), `${STORYBOOK} is in the checkout`).toBe(true);
  expect(existsSync(join(REPO, STORYBOOK_LOOK)), `${STORYBOOK_LOOK} is in the checkout`).toBe(true);
  return { doc: JSON.parse(readFileSync(join(REPO, STORYBOOK), 'utf8')) as JsonObject, look: readFileSync(join(REPO, STORYBOOK_LOOK)) };
}

const copyOf = <V extends JsonValue>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
const itemsOf = (doc: JsonObject): JsonObject => (isObject(doc['items']) ? doc['items'] : {});
const kindOf = (item: JsonValue | undefined): string => (isObject(item) && typeof item['kind'] === 'string' ? item['kind'] : '');

export const trailIdsOf = (doc: JsonObject): string[] => Object.entries(itemsOf(doc)).filter(([, item]) => kindOf(item) === PARTICLES).map(([id]) => id);

export function withoutTrail(doc: JsonObject): JsonObject {
  const out = copyOf(doc);
  for (const id of trailIdsOf(doc)) delete (out['items'] as JsonObject)[id];
  return out;
}

export function withTrailKind(doc: JsonObject, kind: string): JsonObject {
  const out = copyOf(doc);
  for (const id of trailIdsOf(doc)) ((out['items'] as JsonObject)[id] as JsonObject)['kind'] = kind;
  return out;
}

export function withCube(doc: JsonObject, kind: string): JsonObject {
  const out = copyOf(doc);
  (out['items'] as JsonObject)[CUBE] = { id: CUBE, kind, name: 'A cube', order: 'z0', params: { size: [8, 8, 8] }, at: { pos: [0, 17.5, -8] } };
  return out;
}

export function presentAt6s(bin: string, castle: Castle, docs: JsonObject[], include: string[]): { evidence: string; replies: JsonObject[] } {
  const evidence = scratch();
  const sha = createHash('sha256').update(castle.look).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), castle.look);
  const ids = docs.map((_, i) => DOC_IDS[i]!);
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-6113', name: 'Test agent 6113', process: { pid: 6113, start: 1000 } } },
    panels: Object.fromEntries(ids.map((id) => [`panel-${id}`, { rect: [0, 0, SIZE[0], SIZE[1]] }])),
    docs: Object.fromEntries(ids.map((id) => [id, { panel: `panel-${id}` }])),
    calls: docs.map((document, i) => ({ call: 'deep_show', session: SESSION, doc: ids[i]!, document, t: AT, size: SIZE, include })),
  };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = `${run.stdout ?? ''}`.split('\n').find(Boolean);
  const answer = line === undefined ? null : (JSON.parse(line) as JsonObject);
  const replies = answer?.['ok'] === true && Array.isArray(answer['replies']) ? (answer['replies'] as JsonObject[]) : [];
  if (replies.length !== docs.length) blocked(`deep-show run answered ${answer ? shown(answer) : `nothing, exit ${run.status ?? run.signal}: ${`${run.stderr ?? ''}`.slice(-1500)}`}`);
  return { evidence, replies };
}

export function presentedFailures(reply: JsonObject, name: string): string[] {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  if (reply['outcome'] === 'presented' && errors.length === 0) return [];
  return [`${name} is not presented at ${AT}: ${shown(reply)}`];
}

export function unknownKindNotices(reply: JsonObject): JsonObject[] {
  return (Array.isArray(reply['notices']) ? reply['notices'] : []).filter((n): n is JsonObject => isObject(n) && n['code'] === 'unknown_kind');
}

export function noUnknownKindFailures(reply: JsonObject, name: string): string[] {
  return [...presentedFailures(reply, name), ...unknownKindNotices(reply).map((n) => `${name} gets an unknown_kind notice: ${shown(n)}`)];
}

export function skippedAndNamedFailures(reply: JsonObject, name: string, id: string, kind: string): string[] {
  const named = unknownKindNotices(reply).filter((n) => n['actual'] === kind && Array.isArray(n['ids']) && n['ids'].includes(id) && n['path'] === `items/${id}/kind`);
  return [...presentedFailures(reply, name), ...(named.length === 1 ? [] : [`${name} gets ${named.length} unknown_kind notices naming ${id} of ${kind} at items/${id}/kind, not one: ${shown(reply['notices'])}`])];
}

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the snapshot is not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`the snapshot PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

export function pictureOf(evidence: string, reply: JsonObject, name: string): Image {
  expect(presentedFailures(reply, name), `${name} is presented`).toEqual([]);
  const snapshots = Array.isArray(reply['snapshots']) ? reply['snapshots'] : [];
  expect(snapshots.length, `${name} has one snapshot: ${shown(reply)}`).toBe(1);
  const sha = isObject(snapshots[0]) ? String(snapshots[0]['sha256']) : '';
  const file = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(file), `${name}'s snapshot ${sha} is in the evidence store`).toBe(true);
  const image = decodePng(readFileSync(file));
  expect([image.width, image.height], `${name}'s picture is ${SIZE[0]} × ${SIZE[1]}`).toEqual(SIZE);
  return image;
}

export function differingPixels(a: Image, b: Image): number {
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const o = i * 4;
    if (a.rgba[o] !== b.rgba[o] || a.rgba[o + 1] !== b.rgba[o + 1] || a.rgba[o + 2] !== b.rgba[o + 2]) n++;
  }
  return n;
}

export function trailDrawnFailures(bin: string, castle: Castle, doc: JsonObject, name: string): string[] {
  const { evidence, replies } = presentAt6s(bin, castle, [doc, withoutTrail(castle.doc)], ['issues', 'pixels']);
  const differ = differingPixels(pictureOf(evidence, replies[0]!, name), pictureOf(evidence, replies[1]!, 'the castle without its trail'));
  return differ >= TRAIL_PX ? [] : [`${name}: the app's picture at ${AT} differs from the castle without its trail in ${differ} px, not at least ${TRAIL_PX}`];
}

export function cubeSkippedFailures(bin: string, castle: Castle, kind: string): string[] {
  const { evidence, replies } = presentAt6s(bin, castle, [withCube(castle.doc, kind), castle.doc], ['issues', 'pixels']);
  const differ = differingPixels(pictureOf(evidence, replies[0]!, `the castle with a ${kind} cube`), pictureOf(evidence, replies[1]!, 'the castle'));
  return differ === 0 ? [] : [`the castle with a ${kind} cube: the app's picture at ${AT} differs from the castle's in ${differ} px, not none`];
}
