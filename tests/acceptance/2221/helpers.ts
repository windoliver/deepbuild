import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW_NAME = 'deep-show';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetOf = (env: NodeJS.ProcessEnv): string => (env['CARGO_TARGET_DIR'] ? resolve(REPO, env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe('string');
  return value as string;
}
export const show = (v: JsonValue | undefined, max = 2000): string => JSON.stringify(v)?.slice(0, max) ?? 'undefined';
const text = (value: JsonValue): string => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = (bytes: string): string => createHash('sha256').update(bytes).digest('hex');

export const FLICKS_PER_SECOND = 705_600_000;
export const flicks = (seconds: number): number => seconds * FLICKS_PER_SECOND;

const CARGO_ENV: NodeJS.ProcessEnv = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };

function buildR1(to: string): string {
  const args = ['build', '--locked', '--bin', SHOW_NAME, '--no-default-features', '--features', 'r1'];
  const env = { ...process.env, ...CARGO_ENV };
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n')}`;
  copyFileSync(join(targetOf(env), 'debug', exe(SHOW_NAME)), to);
  return '';
}

export interface Suite { bin: () => string; dir: () => string }

export function useSuite(): Suite {
  let dir = '';
  let bin = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2221-'));
    bin = join(dir, `${SHOW_NAME}-r1`);
    error = buildR1(bin);
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin(): string {
      expect(error, `the binary builds: ${SHOW_NAME} with features r1`).toBe('');
      return bin;
    },
    dir(): string {
      return dir;
    },
  };
}

export function run(bin: string, sc: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${SHOW_NAME} run: ${r.error.message}`);
  expect(r.status, `${SHOW_NAME} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((line) => line !== '');
  expect(lines.length, `${SHOW_NAME} run: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${SHOW_NAME} run: the answer`);
  expect(out['ok'], `${SHOW_NAME} run refused the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], 'run: replies').map((v, i) => obj(v, `run: replies[${i}]`));
  expect(replies.length, 'run: one reply per call').toBe(arr(sc['calls'], 'the scenario\'s calls').length);
  return replies;
}

const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 },
  { pid: 3000, ppid: 1, start: 100 },
  { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 },
];
const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const DOC = { a: ulid('01JB2221D', 1), b: ulid('01JB2221D', 2), c: ulid('01JB2221D', 3), d: ulid('01JB2221D', 4) } as const;

export interface PackFixture { id: string; version: string; dir: string }
export const packAt = (p: PackFixture): string => `${p.id}@${p.version}`;

export function scenario(evidence: string, calls: JsonObject[], extra: { packs?: readonly PackFixture[]; planted?: string } = {}): JsonObject {
  return {
    evidence,
    sessions: {},
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: Object.fromEntries(Object.values(DOC).map((d) => [d, { panel: 'main' }])),
    ...(extra.packs ? { packs: extra.packs.map((p) => ({ id: p.id, dir: p.dir })) } : {}),
    ...(extra.planted ? { planted: extra.planted } : {}),
    calls,
  };
}

export function board(title: string, packs: readonly string[], items: JsonObject[], more: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'board', title, description: `${title}, a board of the #2221 acceptance suite.`, size: [640, 480],
    ...(packs.length ? { packs: [...packs] } : {}), items: Object.fromEntries(items.map((i) => [String(i['id']), i])), ...more,
  };
}
export const item = (id: string, kind: string, params: JsonObject, order: string, pos: [number, number] = [20, 20]): JsonObject =>
  ({ id, kind, name: id, order, params, at: { pos: [pos[0], pos[1], 0] } });
export const present = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep show', peer: YOU_PEER, doc, document, include: ['issues'] });
export const PACKS: JsonObject = { call: 'packs' };

export function channel(target: string, keys: [number, number][]): JsonObject {
  return {
    target, type: 'f32',
    keys: Object.fromEntries(keys.map(([t, value], k) => [`k${k}`, { t: `${t}s`, value, interp: 'linear' }])),
  };
}

export interface Issue { code: string; severity: string; ids: string[]; path: string; actual: JsonValue | undefined; raw: JsonObject }
function issueOf(v: JsonValue, what: string): Issue {
  const o = obj(v, what);
  return {
    code: str(o['code'], `${what}.code`), severity: typeof o['severity'] === 'string' ? o['severity'] : '',
    ids: Array.isArray(o['ids']) ? o['ids'].map(String) : [], path: typeof o['path'] === 'string' ? o['path'] : '', actual: o['actual'], raw: o,
  };
}
export function issues(reply: JsonObject, what = 'the reply'): Issue[] {
  return arr(reply['issues'] ?? [], `${what}: issues`).map((v, i) => issueOf(v, `${what}: issues[${i}]`));
}
export const naming = (list: Issue[], id: string): Issue[] => list.filter((i) => i.ids.includes(id) || i.path === `items/${id}` || i.path.startsWith(`items/${id}/`));
export const outcome = (reply: JsonObject): string => String(reply['outcome']);
export const field = (i: Issue, key: string): JsonValue | undefined => (isObject(i.actual) ? i.actual[key] : undefined);

export interface PackRow { pack: string; version: string; state: string; issues: Issue[] }
export function packRow(reply: JsonObject, p: PackFixture): PackRow {
  const rows = arr(reply['packs'], 'packs: packs').map((v, i) => obj(v, `packs[${i}]`)).filter((r) => r['pack'] === p.id && String(r['version'] ?? '') === p.version);
  expect(rows.length, `the packs reply has one row for ${packAt(p)}: ${show(reply)}`).toBe(1);
  const o = rows[0]!;
  return { pack: p.id, version: p.version, state: str(o['state'] ?? o['outcome'], `${packAt(p)}: state`), issues: issues(o, packAt(p)) };
}
export function installed(reply: JsonObject, p: PackFixture): void {
  const row = packRow(reply, p);
  expect(row.state, `${packAt(p)} installs: ${show(row.issues.map((i) => i.raw))}`).toBe('installed');
}

export interface KindSpec {
  recipe: JsonObject;
  rules: JsonObject[];
  examples: JsonObject[];
  twins: { params: JsonObject; expect: string }[];
  items: number;
}

export function writePack(dir: string, owner: string, name: string, version: string, kinds: Record<string, KindSpec>): PackFixture {
  mkdirSync(dir, { recursive: true });
  const at = `${owner}/${name}@${version}`;
  const assets: JsonObject[] = [];
  const asset = (path: string, body: string): string => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
    const h = sha256(body);
    assets.push({ path, sha256: h, size: Buffer.byteLength(body), license: 'MIT' });
    return h;
  };
  const example = (kind: string, params: JsonObject, title: string): string => text({
    format: 1, profile: 'board', title, description: `${title}: one ${kind} item of the #2221 suite's ${name} pack.`, size: [640, 480],
    packs: [at], items: { x1: { id: 'x1', kind, name: 'X1', order: 'a0', params } },
  });
  const recipes: JsonObject = {};
  const declared: JsonObject = {};
  for (const [kind, spec] of Object.entries(kinds)) {
    writeFileSync(join(dir, `${kind}.json`), text(spec.recipe));
    recipes[kind] = `${kind}.json`;
    const stem = kind.replace(/[^a-z0-9]+/g, '-');
    declared[kind] = {
      minor: 0, recipe: kind, children: [], capabilities: { pickable: true, snap: false },
      rules: spec.rules,
      twins: spec.twins.map((t, k) => ({ example: asset(`examples/${stem}-twin-${k}.json`, example(kind, t.params, `${kind} breaking ${t.expect}`)), expect: t.expect })),
      migrate: {},
      examples: spec.examples.map((p, k) => asset(`examples/${stem}-clean-${k}.json`, example(kind, p, `${kind}, clean example ${k}`))),
      cost: { class: 'figure', at_defaults: { cpu_ms: 0.5, gpu_ms: 0.2, items: spec.items } },
    };
  }
  writeFileSync(join(dir, 'pack.json'), text({
    name, version, license: 'MIT', description: `A test pack of the #2221 acceptance suite, by an outside owner.`,
    requires: { core: '>=0.0.0', modules: { marks2d: '>=0.0.0' } }, recipes, kinds: declared, assets,
  }));
  return { id: `${owner}/${name}`, version, dir };
}

const recipeHead = (id: string, title: string, description: string): JsonObject => ({
  id, version: '1.0', title, license: 'MIT', author: 'the #2221 acceptance suite', description,
});
const rect = (box: JsonValue[], extra: JsonObject = {}): JsonObject => ({ box, ...extra, paint: { fill: { role: 'muted' } } });

export const RACK_KIND = 'rack.posts@1';
export const ROUND = 'rack.round';
export const REACH = 'rack.reach';
export const ROUND_EXPR = 'posts.radius <= 6';
export const REACH_EXPR = 'span <= 400';
export function writeRack(dir: string): PackFixture {
  return writePack(join(dir, 'rack-1.0.0'), 'acme', 'rack', '1.0.0', {
    [RACK_KIND]: {
      recipe: {
        ...recipeHead('rack.posts', 'Posts', 'A row of count posts, pitch apart, each a rounded rect whose corner radius grows by 2 per post.'),
        inputs: {
          count: { type: 'integer', default: 3, min: 1, max: 8, about: 'how many posts' },
          gap: { type: 'number', default: 10, min: 0, max: 100, about: 'the space between two posts' },
        },
        let: { pitch: '40 + gap' },
        steps: {
          posts: {
            op: 'mark', kind: 'rect@1', repeat: { count: 'count', as: 'i' },
            params: rect([0, 0, 40, 40], { radius: '(i + 1) * 2' }),
            at: { pos: ['i * pitch', 0, 0] },
          },
        },
        outputs: { parts: ['posts'], values: { span: 'count * pitch' } },
      },
      rules: [
        { code: ROUND, expr: ROUND_EXPR, at: 'rest', fix: 'Use fewer posts, so no post rounds past 6.' },
        { code: REACH, expr: REACH_EXPR, at: 'rest', fix: 'Use fewer posts or a smaller gap, so the row spans at most 400.' },
      ],
      examples: [{}, { count: 2, gap: 50 }],
      twins: [{ params: { count: 4 }, expect: ROUND }, { params: { count: 3, gap: 100 }, expect: REACH }],
      items: 4,
    },
  });
}

export const LIFT_KIND = 'lift.arm@1';
export const TILT = 'lift.tilt';
export const TILT_TIMES = [0, 1, 2, 3, 4];
export function writeLift(dir: string): PackFixture {
  return writePack(join(dir, 'lift-1.0.0'), 'acme', 'lift', '1.0.0', {
    [LIFT_KIND]: {
      recipe: {
        ...recipeHead('lift.arm', 'Arm', 'An arm raised by angle degrees, drawn as one bar.'),
        inputs: { angle: { type: 'number', default: 10, min: 0, max: 90, about: 'how far the arm is raised, in degrees' } },
        steps: { bar: { op: 'mark', kind: 'rect@1', params: rect([0, 0, 'angle + 10', 4]) } },
        outputs: { parts: ['bar'] },
      },
      rules: [{ code: TILT, expr: 'angle <= 60', at: TILT_TIMES.map((t) => `${t}s`), fix: 'Keep the arm at 60 degrees or less.' }],
      examples: [{}],
      twins: [{ params: { angle: 70 }, expect: TILT }],
      items: 2,
    },
  });
}

export const DIAL_KIND = 'dial.knob@1';
export const SOFT = { min: 10, max: 80 };
export function writeDial(dir: string): PackFixture {
  return writePack(join(dir, 'dial-1.0.0'), 'acme', 'dial', '1.0.0', {
    [DIAL_KIND]: {
      recipe: {
        ...recipeHead('dial.knob', 'Knob', 'A knob turned by turn, drawn as one bar.'),
        inputs: { turn: { type: 'number', default: 50, min: 0, max: 100, soft_min: SOFT.min, soft_max: SOFT.max, about: 'how far the knob is turned' } },
        steps: { face: { op: 'mark', kind: 'rect@1', params: rect([0, 0, 'turn + 10', 20]) } },
        outputs: { parts: ['face'] },
      },
      rules: [],
      examples: [{}],
      twins: [],
      items: 2,
    },
  });
}

export function tempDir(root: string, tag: string): string {
  return mkdtempSync(join(root, `${tag}-`));
}
