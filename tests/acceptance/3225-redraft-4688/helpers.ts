import { spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BUILD_ARGS = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];

const ITEMS = 1000;
const RELATIONS = 64;
export const READS_PER_RUN = 40;
const BOXES = ITEMS - 1;
const GROUPS = 8;
const RELS = ['on', 'inside', 'next_to', 'against', 'facing', 'near', 'apart'] as const;

function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function buildRelease(dir: string, timeoutMs: number): { bin: string; error: string } {
  const r = spawnSync('cargo', BUILD_ARGS, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: a cold release build of deep-show, past which the build is stopped
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });
  if (r.error) return { bin: '', error: `cargo ${BUILD_ARGS.join(' ')} did not finish: ${r.error.message}` };
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
    return { bin: '', error: `cargo ${BUILD_ARGS.join(' ')} exited ${String(r.status)}:\n${lines.join('\n').slice(-4000)}` };
  }
  const bin = join(dir, SHOW);
  copyFileSync(join(TARGET, 'release', SHOW), bin);
  return { bin, error: '' };
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB3225D', 1);
const CLAIM = `claim:${ulid('01JB3225C', 1)}`;
const LAYER = 'alpha-main';
const REQUIREMENTS: string[] = Array.from({ length: READS_PER_RUN }, (_, k) => `req:${ulid('01JB3225Q', k + 1)}`);

const boxId = (k: number): string => `i${String(k).padStart(3, '0')}`;
const groupId = (g: number): string => `g${g}`;

function solid(id: string, order: number, size: number[], pos: number[], yaw: number): JsonObject {
  return {
    id, name: id, kind: 'mark.box@1', layer: LAYER, order: `a${String(order).padStart(4, '0')}`,
    params: { size }, at: { pos, rot: [0, yaw, 0] },
  };
}

function sceneDoc(): JsonObject {
  const items: JsonObject = { floor: solid('floor', 0, [60, 0.1, 60], [0, -0.05, 0], 0) };
  for (let k = 0; k < BOXES; k++) {
    const [i, j] = [k % 32, Math.floor(k / 32)];
    items[boxId(k)] = solid(boxId(k), k + 1, [0.4, 0.4, 0.4], [-24 + i * 1.5, 0.2, -24 + j * 1.5], (k % 4) * 90);
  }
  const collections: JsonObject = { all: { members: Array.from({ length: BOXES }, (_, k) => boxId(k)) } };
  for (let g = 0; g < GROUPS; g++) {
    collections[groupId(g)] = { members: Array.from({ length: BOXES }, (_, k) => k).filter((k) => k % GROUPS === g).map(boxId) };
  }
  return {
    format: 1, profile: 'scene', title: 'A thousand items',
    description: 'A floor and 999 boxes on it, grouped in eight collections: a #3225 budget fixture.', size: [640, 480],
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Alpha', order: 'a0' } },
    items, collections,
  };
}

function stated(): JsonObject[] {
  const out: JsonObject[] = [];
  for (let g = 0; g < GROUPS; g++) out.push({ a: groupId(g), rel: 'on', b: 'floor', count: [0, BOXES] });
  for (let j = out.length; j < RELATIONS; j++) {
    const rel = RELS[j % RELS.length]!;
    const a = boxId((j * 17) % BOXES);
    const b = rel === 'inside' ? 'all' : boxId((j * 17 + 1) % BOXES);
    out.push(rel === 'near' || rel === 'apart' ? { a, rel, b, d: 2 } : { a, rel, b });
  }
  return out;
}

function resultsPerReading(): number {
  const doc = sceneDoc();
  const collections = doc['collections'];
  return stated().reduce((sum, r) => {
    const group = isObject(collections) ? collections[String(r['a'])] : undefined;
    const members = isObject(group) ? group['members'] : undefined;
    return sum + (Array.isArray(members) ? members.length : 1);
  }, 0);
}

export function scenario(evidence: string): JsonObject {
  const check: JsonObject = { kind: 'scene.relations', expect: stated() };
  return {
    evidence,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: relations', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main', document: sceneDoc() } },
    claims: { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements: REQUIREMENTS.map((id) => ({ id, check })) } },
    calls: [{ call: 'verdict', claim: CLAIM }],
  };
}

interface Read { perReadingMs: number; failures: string[] }

export function readOf(stdout: string, stderr: string, status: number | null): Read {
  const failures: string[] = [];
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (status !== 0 || lines.length !== 1) {
    return { perReadingMs: Number.NaN, failures: [`deep-show run exits 0 with one line, got ${String(status)} and ${lines.length}: ${stdout.slice(0, 1500)} ${stderr.slice(-3000)}`] };
  }
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const replies = isObject(answer) && answer['ok'] === true ? answer['replies'] : undefined;
  const verdict = Array.isArray(replies) ? replies[0] : undefined;
  const rows = isObject(verdict) && Array.isArray(verdict['requirements']) ? verdict['requirements'].filter(isObject) : [];
  const want = resultsPerReading();
  let total = 0;
  for (const id of REQUIREMENTS) {
    const row = rows.find((r) => r['id'] === id);
    if (!row) { failures.push(`the verdict has no row for ${id}: ${brief(answer)}`); continue; }
    const results = row['results'];
    const timing = row['timing'];
    const ms = isObject(timing) ? timing['check_ms'] : undefined;
    if (row['kind'] !== 'scene.relations') failures.push(`${id} is not a scene.relations row: ${brief(row)}`);
    if (row['result'] !== 'PASS' && row['result'] !== 'FAIL') failures.push(`${id} reads ${String(row['result'])}, not a reading of every relation: ${brief(row)}`);
    if (!Array.isArray(results) || results.length !== want) failures.push(`${id} gives ${Array.isArray(results) ? results.length : 'no'} results, not ${want}: ${brief(row)}`);
    if (typeof ms !== 'number') failures.push(`${id} gives no timing.check_ms: ${brief(row)}`);
    else total += ms;
  }
  return { perReadingMs: total / REQUIREMENTS.length, failures };
}
