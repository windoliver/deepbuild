import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import {
  REPO, arr, derivedOf, isObject, obj, runShow, scenario, show, shown,
  type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';

export type { JsonObject, JsonValue };
export type Box = [number, number, number, number];
export type V2 = [number, number];

export const SLOW = 3_600_000;

export const PACK: Pack = { id: 'deepbuild/scene_m', version: '1.3.0', dir: join(REPO, 'packs', 'scene_m-1.3.0') };
export const PACK_AT = `${PACK.id}@${PACK.version}`;

export type Planted =
  | 'scene2d_angle_as_written'
  | 'scene2d_top_left_at_position'
  | 'scene2d_expand_dropped'
  | 'scene2d_full_rect_fixed'
  | 'scene2d_timer_target_removed'
  | 'scene2d_mainloop_target_removed'
  | 'scene2d_alias_dropped';

export const docId = (n: number): string => `01JB2038D${String(n).padStart(17, '0')}`;

const fmt = (x: number): string => (Number.isFinite(x) ? String(Math.round(x * 1e3) / 1e3) : String(x));
export const fmtPoint = (p: readonly number[]): string => `(${p.map(fmt).join(', ')})`;
export const fmtBox = (b: Box): string => `x ${fmt(b[0])}..${fmt(b[2])}, y ${fmt(b[1])}..${fmt(b[3])}`;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export const PICTURE = { w: 64, h: 32 } as const;
export const CORNER_COLORS = { topLeft: [255, 0, 0], topRight: [0, 200, 0], bottomRight: [0, 0, 255], bottomLeft: [255, 220, 0] } as const;
const GROUND = [128, 128, 128] as const;
const MARKER = [255, 255, 255] as const;

export function texelOf(x: number, y: number): readonly number[] {
  const { w, h } = PICTURE;
  const left = x < 4; const right = x >= w - 4; const top = y < 4; const bottom = y >= h - 4;
  if (top && left) return CORNER_COLORS.topLeft;
  if (top && right) return CORNER_COLORS.topRight;
  if (bottom && right) return CORNER_COLORS.bottomRight;
  if (bottom && left) return CORNER_COLORS.bottomLeft;
  const bar = y >= 8 && y < 11 && x >= 8 && x < 24;
  const post = x >= 8 && x < 11 && y >= 8 && y < 24;
  return bar || post ? MARKER : GROUND;
}

export function picturePng(): Buffer {
  const { w, h } = PICTURE;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  const raw = Buffer.alloc(h * (1 + 3 * w));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + 3 * w);
    for (let x = 0; x < w; x++) {
      const t = texelOf(x, y);
      raw[row + 1 + 3 * x] = t[0]!; raw[row + 2 + 3 * x] = t[1]!; raw[row + 3 + 3 * x] = t[2]!;
    }
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export async function putPicture(evidence: string): Promise<string> {
  const store = await openEvidenceStore({ root: evidence });
  const stored = await store.connect({ role: 'you', via: 'drop' }).put({
    bytes: picturePng(), declares: 'png', kind: 'image', source: 'tests/acceptance/2038', redaction: 'complete', license: { name: 'CC0-1.0', allows: ['export', 'report', 'post'] },
  });
  if (stored.status !== 'stored') throw Error(`the evidence store refused the test's PNG: ${stored.reason}`);
  return stored.evidence.sha256;
}

export function boardDoc(title: string, size: V2, items: Record<string, JsonObject>, packs: readonly string[], asset?: string): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { withIds[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  const doc: JsonObject = { format: 1, profile: 'board', title, description: `${title}: a #2038 acceptance fixture.`, size, packs: [...packs], items: withIds };
  if (asset) doc['assets'] = { picture: { sha256: asset, license: 'CC0-1.0' } };
  return doc;
}

export interface Shown { title: string; reply: JsonObject; values: JsonObject }
export interface Run { title: string; doc: JsonObject; paths: string[] }

const readCall = (doc: string, session: JsonValue | undefined, paths: string[]): JsonObject =>
  ({ call: 'deep_query', session: session ?? null, doc, paths, at: ['0s'] });

export function showAll(bin: string, evidence: string, runs: Run[], planted?: Planted): Shown[] {
  const ids = runs.map((_, i) => docId(i + 1));
  const calls: JsonObject[] = [];
  runs.forEach((r, i) => {
    const s = show(ids[i]!, r.doc);
    calls.push(s);
    if (r.paths.length) calls.push(readCall(ids[i]!, s['session'], r.paths));
  });
  const sc = scenario(evidence, ids, calls, [PACK]);
  if (planted) sc['planted'] = planted;
  const replies = runShow(bin, sc);
  let k = 0;
  return runs.map((r) => {
    const reply = replies[k++]!;
    const read = r.paths.length ? replies[k++]! : {};
    const values = isObject(read['values']) ? read['values'] : {};
    return { title: r.title, reply, values };
  });
}

export const boundsPath = (id: string): string => `items/${id}/bounds`;
export const cornersPath = (id: string): string => `items/${id}/corners`;

const finite = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function boxOf(s: Shown, id: string): { box?: Box; problem?: string } {
  const at = s.values[boundsPath(id)];
  const first = Array.isArray(at) ? at[0] : undefined;
  const lo = Array.isArray(first) ? first[0] : undefined;
  const hi = Array.isArray(first) ? first[1] : undefined;
  if (Array.isArray(lo) && Array.isArray(hi) && finite(lo[0]) && finite(lo[1]) && finite(hi[0]) && finite(hi[1])) {
    return { box: [lo[0], lo[1], hi[0], hi[1]] };
  }
  return { problem: `${s.title}: deep_query read ${boundsPath(id)} as ${shown(at)}; the revision was ${shown(s.reply['outcome'])} with issues ${shown(s.reply['issues'])} and notices ${shown(s.reply['notices'])}` };
}

export function cornersOf(s: Shown, id: string): { corners?: V2[]; problem?: string } {
  const at = s.values[cornersPath(id)];
  const first = Array.isArray(at) ? at[0] : undefined;
  if (Array.isArray(first) && first.length === 4 && first.every((p) => Array.isArray(p) && p.length === 2 && finite(p[0]) && finite(p[1]))) {
    return { corners: first.map((p) => [(p as number[])[0]!, (p as number[])[1]!] as V2) };
  }
  return { problem: `${s.title}: deep_query read ${cornersPath(id)} as ${shown(at)}, not four corners [[x, y], …]` };
}

export const boxMiss = (got: Box, want: Box): number => Math.max(...got.map((g, i) => Math.abs(g - want[i]!)));

export function boxProblems(s: Shown, what: string, id: string, want: Box, tolerance: number): string[] {
  const { box, problem } = boxOf(s, id);
  if (!box) return [`${what}: ${problem!}`];
  const miss = boxMiss(box, want);
  return miss <= tolerance ? [] : [`${what}: ${id}'s evaluated bounds run ${fmtBox(box)} u, not ${fmtBox(want)} u within ${tolerance} u (off by ${fmt(miss)} u)`];
}

export interface Entry { code: string; severity: string; path: string; fix: string; close: JsonValue[]; raw: JsonObject }

export function entriesOf(reply: JsonObject): Entry[] {
  const read = (key: 'issues' | 'notices'): Entry[] => {
    const list = reply[key];
    if (!Array.isArray(list)) return [];
    return list.filter(isObject).map((o) => ({
      code: String(o['code']),
      severity: String(o['severity'] ?? (key === 'notices' ? 'notice' : '')),
      path: typeof o['path'] === 'string' ? o['path'] : '',
      fix: typeof o['fix'] === 'string' ? o['fix'] : '',
      close: Array.isArray(o['close']) ? o['close'] : [],
      raw: o,
    }));
  };
  return [...read('issues'), ...read('notices')];
}

export const errorsOf = (reply: JsonObject): Entry[] => entriesOf(reply).filter((e) => e.severity === 'error');
export const unknownKinds = (reply: JsonObject): Entry[] => entriesOf(reply).filter((e) => e.code === 'unknown_kind');

export interface Expect { id: string; kind: string }
export function expansionProblems(reply: JsonObject, word: string, instance: string, want: readonly Expect[]): string[] {
  const got = derivedOf(reply, instance);
  return want.flatMap((w) => {
    const d = got.find((x) => x.id === w.id);
    if (d && d.kind === w.kind) return [];
    return [`${word} \`${instance}\`: expands to ${got.length ? got.map((x) => `${x.id} ${x.kind}`).join(', ') : 'nothing'}, not ${w.id} ${w.kind}`];
  });
}

export interface CensusRow { name: string; state: string; target?: string; reason?: string }

export function censusRows(): CensusRow[] {
  const census = obj(JSON.parse(readFileSync(join(PACK.dir, 'census.json'), 'utf8')) as JsonValue, `${PACK_AT}'s census.json`);
  return arr(census['names'], `${PACK_AT}'s census names`).filter(isObject).map((r) => {
    const row: CensusRow = { name: String(r['name']), state: String(r['state']) };
    if (typeof r['target'] === 'string') row.target = r['target'];
    if (typeof r['reason'] === 'string') row.reason = r['reason'];
    return row;
  });
}

export function aliasesOf(): string[] {
  const pack = obj(JSON.parse(readFileSync(join(PACK.dir, 'pack.json'), 'utf8')) as JsonValue, `${PACK_AT}'s pack.json`);
  return isObject(pack['aliases']) ? Object.keys(pack['aliases']) : [];
}

export interface Ran { status: number | null; output: string; lines: string[] }
export function censusCheck(): Ran {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'census.mjs'), '--check'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`;
  return { status: r.status, output, lines: output.split('\n') };
}
