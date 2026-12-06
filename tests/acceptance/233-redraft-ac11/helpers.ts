import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const ID = 'AC11 #233.f4f81b7b';
export const SIZE: [number, number] = [1920, 1080];
export const FLICKS = 705_600_000;
export const MATH_DOC = '01JB233R110000000000000001';
export const HAND_DOC = '01JB233R110000000000000002';
export const PLANTED_EXPANDS_EACH_FRAME = 'math_expands_each_frame';
// deadline: a cargo build of deep-show may take most of an hour on a cold target; past that the test fails
export const BUILD_MS = 3_600_000;
// deadline: one deep-show run that hangs is killed so its test fails instead of hanging
export const RUN_MS = 600_000;

export const shown = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function mathDocument(): JsonObject {
  const items: Record<string, JsonObject> = {
    ax: { kind: 'math.axes@1', params: { x_range: [-3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5 } },
    curve: { kind: 'math.plot@1', params: { axes: 'ax', f: 'x^2' } },
    mover: { kind: 'rect@1', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } }, at: { pos: [100, 900, 0] } },
  };
  return {
    format: 1, profile: 'figure', title: 'Axes, a parabola and a moving square', description: 'A math@1 document for the frame budget.',
    size: SIZE, transport: { span: '5s' }, packs: ['deepbuild/math@1.0.0'],
    items: Object.fromEntries(Object.entries(items).map(([id, it], k) => [id, { id, name: id, order: `a${k}`, ...it }])),
    channels: { move: { target: 'items/mover/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 100, interp: 'linear' }, k1: { t: '5s', value: 1700 } } } },
  };
}

const handId = (id: string): string => id.replace(/\./g, '__');
export const mathId = (id: string): string => id.replace(/__/g, '.');

export function writtenByHand(doc: JsonObject, presented: JsonObject): { document: JsonObject; derived: string[] } {
  const items: JsonObject = { ...(doc['items'] as JsonObject) };
  const channels: JsonObject = { ...(doc['channels'] as JsonObject) };
  const derived: string[] = [];
  const rows = Array.isArray(presented['expansions']) ? presented['expansions'] : [];
  expect(rows.length, `the math@1 document's check reports what each instance expanded to: ${shown(presented)}`).toBeGreaterThan(0);
  for (const row of rows) {
    if (!isObject(row)) continue;
    delete items[String(row['instance'])];
    for (const [id, item] of Object.entries(isObject(row['derived']) ? row['derived'] : {})) {
      if (!isObject(item)) continue;
      const own: JsonObject = { ...item, id };
      delete own['layer'];
      items[id] = own;
      derived.push(id);
    }
    Object.assign(channels, isObject(row['channels']) ? row['channels'] : {});
  }
  let text = JSON.stringify({ ...doc, title: 'Axes, a parabola and a moving square, written by hand', items, channels });
  for (const id of [...derived].sort((a, b) => b.length - a.length)) {
    text = text.split(`"${id}"`).join(`"${handId(id)}"`).split(`/${id}/`).join(`/${handId(id)}/`).split(`"${id}#`).join(`"${handId(id)}#`);
  }
  const document = JSON.parse(text) as JsonObject;
  delete document['packs'];
  return { document, derived };
}

export function scenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  const out: JsonObject = {
    evidence, sessions: {},
    panels: { one: { rect: [0, 0, ...SIZE] }, two: { rect: [0, 0, ...SIZE] } },
    docs: { [MATH_DOC]: { panel: 'one' }, [HAND_DOC]: { panel: 'two' } },
    packs: ['math', 'verbs'].map((name) => ({ id: `deepbuild/${name}`, dir: join(REPO, 'packs', `${name}-1.0.0`) })),
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    calls,
  };
  if (planted) out['planted'] = planted;
  return out;
}

export const showCall = (doc: string, document: JsonObject): JsonObject =>
  ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc, document, include: ['issues'] });
export const evalCall = (doc: string, seconds: number): JsonObject => ({ call: 'eval', doc, t: Math.round(seconds * FLICKS) });

export function runShow(bin: string, sc: JsonObject): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: RUN_MS, killSignal: 'SIGKILL' });
  expect(run.status, `deep-show run exits 0 (${run.signal ?? 'no signal'}): ${(run.stdout ?? '').slice(0, 1500)} ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const line = (run.stdout ?? '').split('\n').filter((l) => l !== '').at(-1) ?? '';
  const answer = JSON.parse(line) as JsonObject;
  expect(answer['ok'], `deep-show run accepts the scenario: ${shown(answer)}`).toBe(true);
  const replies = answer['replies'] as JsonObject[];
  expect(replies.length, 'one reply per call').toBe((sc['calls'] as JsonValue[]).length);
  return replies;
}

export function presentedClean(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect([reply['outcome'], errors], `${what} is presented with no error issue: ${shown(reply)}`).toEqual(['presented', []]);
}

export function evaluated(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['outcome'], `${what} is evaluated: ${shown(reply)}`).toBe('evaluated');
  return (Array.isArray(reply['nodes']) ? reply['nodes'] : []).filter(isObject);
}

const workOf = (n: JsonObject, rename: (id: string) => string): string =>
  [n['operator'], n['module'], n['phase'], typeof n['item'] === 'string' ? rename(n['item']) : null].map(String).join(' | ');

export function workBeyondHand(mathNodes: JsonObject[], handNodes: JsonObject[], doc: JsonObject): string[] {
  const left = new Map<string, number>();
  for (const n of handNodes.filter((x) => x['run'] === 'ran')) {
    const k = workOf(n, mathId);
    left.set(k, (left.get(k) ?? 0) + 1);
  }
  const items = doc['items'] as JsonObject;
  const extra: string[] = [];
  for (const n of mathNodes.filter((x) => x['run'] === 'ran')) {
    const k = workOf(n, (id) => id);
    const have = left.get(k) ?? 0;
    if (have > 0) { left.set(k, have - 1); continue; }
    const item = typeof n['item'] === 'string' ? n['item'] : '';
    const instance = isObject(items[item]) ? (items[item] as JsonObject)['kind'] : undefined;
    const recipe = typeof n['kind'] === 'string' ? n['kind'] : typeof instance === 'string' ? instance : 'no recipe';
    extra.push(`${String(n['operator'])} ran for ${item || 'no item'} (recipe ${recipe})`);
  }
  return extra;
}

export function useBuild(profile: 'debug' | 'release'): () => string {
  let dir = '';
  let error = '';
  const args = ['build', '--locked', '--bin', 'deep-show', ...(profile === 'release' ? ['--release'] : [])];
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), `deep-233-ac11-${profile}-`));
    const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20, timeout: BUILD_MS, killSignal: 'SIGKILL' });
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${args.join(' ')} failed: ${(run.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), profile, 'deep-show'), join(dir, 'deep-show'));
  }, BUILD_MS);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (error) throw Error(`BLOCKED: ${error}`);
    return join(dir, 'deep-show');
  };
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-233-ac11-')); made.push(d); return d; };
}
