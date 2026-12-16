import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { expect } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC8 = 'AC8 #420.34e8fe7a';
export const SLAB = 'slab@1';
export const PLANTED = 'slab_size_as_shading';

const MIB = 1024 * 1024;
const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: Json | undefined, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const clone = <T extends Json>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

export function deepShow(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) return join(resolve(supplied), 'deep-show');
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (built.error) blocked(`cargo could not run: ${built.error.message}`);
  if (built.status !== 0) blocked(`cargo build --locked --bin deep-show failed: ${(built.stderr ?? '').slice(-3000)}`);
  return join(REPO, 'target', 'debug', 'deep-show');
}

const SESSION = 's420';
const DOC = '01JB420R5806000000000000D1';

function runShow(bin: string, evidence: string, calls: JsonObject[], planted: string | undefined, what: string): JsonObject[] {
  const scenario: JsonObject = {
    evidence,
    sessions: { [SESSION]: { thread: 't420', name: 'An agent: sweeps every path', process: { pid: 4205, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4205, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    calls,
    ...(planted ? { planted } : {}),
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'EPIPE') blocked(`${what}: deep-show run could not run: ${r.error.message}`);
  expect(r.status, `${what}: deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const line = (r.stdout ?? '').split('\n').find((l) => l !== '') ?? '';
  const answer = JSON.parse(line) as Json;
  expect(isObject(answer) && answer['ok'], `${what}: deep-show run takes the scenario: ${brief(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `${what}: one reply per call`).toBe(true);
  return (replies as Json[]).map((x) => (isObject(x) ? x : {}));
}

export function useEvidence(): { dir: () => string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-420-redraft-5806-'));
  return { dir: () => dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

export function kindRows(bin: string, evidence: string): JsonObject[] {
  const [reply] = runShow(bin, evidence, [{ call: 'kinds' }], undefined, 'the kinds call');
  const kinds = reply!['kinds'];
  expect(Array.isArray(kinds), `the kinds call lists kinds: ${brief(reply!)}`).toBe(true);
  const rows = (kinds as Json[]).filter(isObject).filter((k) => k['module'] === 'scene3d' || k['module'] === 'building');
  const fields = runShow(bin, evidence, rows.map((k) => ({ call: 'deep_kinds', op: 'field', path: String(k['kind']) })), undefined, 'the registry\'s fields');
  return rows.map((row, i) => {
    const lines = fields[i]!['lines'];
    expect(Array.isArray(lines), `deep_kinds lists ${String(row['kind'])}'s fields: ${brief(fields[i]!)}`).toBe(true);
    return { ...row, schema: (lines as Json[]).filter(isObject).map((l) => String(l['name'])).filter((n) => !/[.[]/.test(n)) };
  });
}

function stage(evidence: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function gltf(scale: number): Buffer {
  const tri = (s: number): number[] => [0, 0, 0, s, 0, 0, 0, s, 0];
  const data = Buffer.from(new Float32Array([...tri(scale), ...tri(scale * 2)]).buffer);
  const accessor = (i: number, s: number): JsonObject => ({ bufferView: 0, byteOffset: i * 36, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [s, s, 0] });
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: data.length, uri: `data:application/octet-stream;base64,${data.toString('base64')}` }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: data.length }],
    accessors: [accessor(0, scale), accessor(1, scale * 2)],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, { primitives: [{ attributes: { POSITION: 1 } }] }],
    nodes: [{ mesh: 0 }, { mesh: 1 }],
    scenes: [{ nodes: [0, 1] }],
    scene: 0,
  }));
}

function png(rgba: [number, number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(4); head.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(typed));
    return Buffer.concat([head, typed, tail]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 6;
  const row = Buffer.from([0, ...rgba, ...rgba]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat([row, row]))), chunk('IEND', Buffer.alloc(0))]);
}

function ies(peak: number): Buffer {
  return Buffer.from(['IESNA:LM-63-2002', 'TILT=NONE', '1 1000 1 3 1 1 2 0 0 0', '1 1 100', '0 45 90', '0', `${peak} ${peak / 2} 0`, ''].join('\r\n'));
}

interface Assets { gltf: [string, string]; image: [string, string]; ies: [string, string] }
function stageAssets(evidence: string): Assets {
  return {
    gltf: [stage(evidence, gltf(1)), stage(evidence, gltf(1.5))],
    image: [stage(evidence, png([200, 40, 40, 255])), stage(evidence, png([40, 40, 200, 255]))],
    ies: [stage(evidence, ies(1000)), stage(evidence, ies(400))],
  };
}

const HEX64 = /^[0-9a-fA-F]{64}$/;
function namesHash(v: Json | undefined): boolean {
  if (typeof v === 'string') return HEX64.test(v);
  if (Array.isArray(v)) return v.some(namesHash);
  if (isObject(v)) return Object.values(v).some(namesHash);
  return false;
}

function assetPair(kind: string, name: string, assets: Assets): [Json, Json] | undefined {
  if (kind === 'mesh.asset@1' && name === 'sha256') return [assets.gltf[0], assets.gltf[1]];
  if (kind === 'mesh.sequence@1' && name === 'frames') return [[assets.gltf[0]], [assets.gltf[1]]];
  if (kind === 'mesh.sequence@1' && name === 'asset') return [assets.gltf[0], assets.gltf[1]];
  if (kind === 'mark.image@1' && name === 'asset') return [assets.image[0], assets.image[1]];
  if (kind.startsWith('light.') && name === 'distribution') return [assets.ies[0], assets.ies[1]];
  if (kind === 'material@1' && name === 'maps') return [{ base_color: assets.image[0] }, { base_color: assets.image[1] }];
  if (kind === 'material@1' && name === 'normal_map') return [assets.image[0], assets.image[1]];
  return undefined;
}

function withStagedAssets(kind: string, params: JsonObject, assets: Assets): JsonObject {
  const out = clone(params);
  for (const [name, v] of Object.entries(out)) {
    const pair = assetPair(kind, name, assets);
    if (pair && namesHash(v)) out[name] = pair[0];
  }
  return out;
}

interface Step { path: string; from: Json; to: Json; a: JsonObject; b: JsonObject }

function docWith(document: JsonObject, item: string, params: JsonObject): JsonObject {
  const doc = clone(document);
  const items = doc['items'] as JsonObject;
  const it = items[item] as JsonObject;
  it['params'] = params;
  return doc;
}

function setParam(params: JsonObject, name: string, v: Json): JsonObject {
  const out = clone(params);
  if (v === null) delete out[name];
  else out[name] = v;
  return out;
}

const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
const evalCall = (clean: boolean): JsonObject => ({ call: 'eval', doc: DOC, t: 0, clean });

function refusal(reply: JsonObject | undefined): string {
  if (!reply) return 'no reply';
  const issues = Array.isArray(reply['issues']) ? (reply['issues'] as Json[]).filter(isObject) : [];
  const errors = issues.filter((i) => i['severity'] === 'error');
  if (reply['outcome'] !== 'presented' || errors.length) return `${String(reply['outcome'])} ${brief(errors.length ? errors : reply, 500)}`;
  return '';
}

function nodesOf(reply: JsonObject | undefined): Map<string, string> | string {
  if (!reply || reply['outcome'] !== 'evaluated' || !Array.isArray(reply['nodes'])) return `not evaluated: ${brief(reply ?? null, 400)}`;
  const out = new Map<string, string>();
  for (const n of (reply['nodes'] as Json[]).filter(isObject)) out.set(`${String(n['operator'])}@${String(n['item'])}`, `${String(n['key'])} ${String(n['result'])}`);
  return out;
}

function differing(patched: Map<string, string>, clean: Map<string, string>): string[] {
  const places = [...new Set([...patched.keys(), ...clean.keys()])].sort();
  return places.filter((p) => patched.get(p) !== clean.get(p)).map((p) => `${p} (after the patch ${patched.get(p) ?? 'absent'}, clean ${clean.get(p) ?? 'absent'})`);
}

function stepsOf(row: JsonObject, assets: Assets, failures: string[]): { document: JsonObject; item: string; steps: Step[] } | undefined {
  const kind = String(row['kind']);
  const schema = Array.isArray(row['schema']) ? (row['schema'] as Json[]).map(String) : [];
  const names = [...new Set([...schema, ...Object.keys(isObject(row['params']) ? row['params'] : {}), ...Object.keys(isObject(row['dirty']) ? row['dirty'] : {}).map((p) => p.replace(/^params\//, ''))])].sort();
  if (!names.length) {
    failures.push(`${kind}: lists no schema path`);
    return undefined;
  }
  const fixture = row['fixture'];
  if (!isObject(fixture) || !isObject(fixture['document'])) {
    failures.push(`${kind}: no fixture to sweep its paths on, so none of ${names.map((n) => `params/${n}`).join(', ')} is proven`);
    return undefined;
  }
  const document = fixture['document'];
  const item = String(fixture['item']);
  const items = document['items'];
  if (!isObject(items) || !isObject(items[item])) {
    failures.push(`${kind}: its fixture holds no item ${item}, so none of ${names.map((n) => `params/${n}`).join(', ')} is proven`);
    return undefined;
  }
  const base = withStagedAssets(kind, isObject((items[item] as JsonObject)['params']) ? (items[item] as JsonObject)['params'] as JsonObject : {}, assets);
  const sweep = isObject(row['sweep']) ? row['sweep'] : {};
  const steps: Step[] = [];
  for (const name of names) {
    const path = `params/${name}`;
    const pair = assetPair(kind, name, assets) ?? (Array.isArray(sweep[path]) && (sweep[path] as Json[]).length === 2 ? (sweep[path] as [Json, Json]) : undefined);
    if (!pair) {
      failures.push(`${kind} ${path}: no two values to sweep it between`);
      continue;
    }
    const [from, to] = pair;
    if (JSON.stringify(from) === JSON.stringify(to)) {
      failures.push(`${kind} ${path}: sweeps from and to one value, ${brief(from, 120)}, so no patch changes it`);
      continue;
    }
    steps.push({ path, from, to, a: setParam(base, name, from), b: setParam(base, name, to) });
  }
  return { document, item, steps };
}

export function sweepFailures(bin: string, evidence: string, rows: JsonObject[], planted?: string): string[] {
  const assets = stageAssets(evidence);
  const failures: string[] = [];
  for (const row of rows) {
    const kind = String(row['kind']);
    const plan = stepsOf(row, assets, failures);
    if (!plan || !plan.steps.length) continue;
    const calls = plan.steps.flatMap((s) => [showCall(docWith(plan.document, plan.item, s.a)), evalCall(false), showCall(docWith(plan.document, plan.item, s.b)), evalCall(false), evalCall(true)]);
    const replies = runShow(bin, evidence, calls, planted, `${kind}'s sweep`);
    plan.steps.forEach((s, i) => {
      const [showA, , showB, patched, clean] = replies.slice(i * 5, i * 5 + 5);
      const at = `${kind} ${s.path}`;
      const refusedA = refusal(showA);
      if (refusedA) return void failures.push(`${at}: the fixture at ${brief(s.from, 120)} is not presented: ${refusedA}`);
      const refusedB = refusal(showB);
      if (refusedB) return void failures.push(`${at}: the patch to ${brief(s.to, 120)} is not presented: ${refusedB}`);
      if (JSON.stringify(showB!['changed']) !== JSON.stringify([plan.item])) return void failures.push(`${at}: the patch to ${brief(s.to, 120)} changes ${brief(showB!['changed'] ?? null, 200)}, not ${plan.item} alone`);
      const p = nodesOf(patched);
      const c = nodesOf(clean);
      if (typeof p === 'string') return void failures.push(`${at}: the frame after the patch is ${p}`);
      if (typeof c === 'string') return void failures.push(`${at}: the clean rebuild is ${c}`);
      const diff = differing(p, c);
      if (diff.length) failures.push(`${at}: the frame after a patch from ${brief(s.from, 120)} to ${brief(s.to, 120)} differs from a clean rebuild at ${diff.slice(0, 4).join('; ')}`);
    });
  }
  return failures;
}
