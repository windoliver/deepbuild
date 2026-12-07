import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, arr, brief, buildInto, errors, isObject, num, obj, present, run, scenario, type JsonObject, type JsonValue, type Pack } from '../222/helpers.ts';

export { REPO, arr, brief, errors, inconclusive, isObject, num, obj, present, run, scenario, useFolders, type JsonObject, type JsonValue, type Pack } from '../222/helpers.ts';

export const AC11 = 'AC11 #233.f4f81b7b';
export const TIMEOUT = 7_200_000; // deadline: a release build of deep-show's full set, here and at the merge base, takes most of an hour each on a loaded machine
export const MATH_DOC = '01JB233C0000000000000000011';
export const HAND_DOC = '01JB233C0000000000000000012';
export const SPAN_S = 5;
export const FPS = 60;
export const TIMED_FRAMES = SPAN_S * FPS;
export const WARM_FRAMES = 60;
export const RUNS = 5;
export const MATH_AT = 'deepbuild/math@1.0.0';

export const packsIn = (root: string): Pack[] => [
  { id: 'deepbuild/math', version: '1.0.0', dir: join(root, 'packs', 'math-1.0.0') },
  { id: 'deepbuild/verbs', version: '1.0.0', dir: join(root, 'packs', 'verbs-1.0.0') },
];

export function useReleaseShow(): () => string {
  let built = { bin: '', error: 'not built' };
  const dir = join(REPO, 'target', 'acceptance-233-ac11c-bin');
  beforeAll(() => {
    mkdirSync(dir, { recursive: true });
    built = buildInto(true, dir);
  }, TIMEOUT); // deadline: a first release build of deep-show's full set takes most of an hour on a loaded machine
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return () => { expect(built.error, 'deep-show (full, release) builds').toBe(''); return built.bin; };
}

export function mergeBase(): string {
  return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
}

export function mergeBaseShow(sha: string): { bin: string; root: string; error: string } {
  const root = join(REPO, 'target', 'acceptance-233-ac11c-base', sha.slice(0, 12));
  const marker = join(root, '.exported');
  if (!existsSync(marker)) {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    const tar = `${root}.tar`;
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', root]);
    rmSync(tar, { force: true });
    writeFileSync(marker, sha);
  }
  const args = ['build', '--locked', '--release', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_TARGET_DIR: join(root, 'target'), CARGO_INCREMENTAL: '0' } });
  const error = r.error ? `cargo could not run: ${r.error.message}` : r.status !== 0 ? `cargo ${args.join(' ')} at ${sha.slice(0, 12)} failed:\n${(r.stderr ?? '').slice(-4000)}` : '';
  return { bin: join(root, 'target', 'release', 'deep-show'), root, error };
}

const item = (id: string, kind: string, order: string, params: JsonObject): JsonObject => ({ id, kind, name: id, order, params });

export function mathDoc(channels: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'film', title: 'A parabola on math@1 axes', description: 'math.axes with math.plot of x^2, the x scale keyed wider over the span.',
    size: [1920, 1080], transport: { span: `${SPAN_S}s` }, packs: [MATH_AT],
    items: {
      ax: item('ax', 'math.axes@1', 'b0', { x_range: [-3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5 }),
      curve: item('curve', 'math.plot@1', 'b1', { axes: 'ax', f: 'x^2' }),
    },
    ...(Object.keys(channels).length ? { channels } : {}),
  };
}

export interface ExpansionRow { instance: string; kind: string; derived: Record<string, JsonObject>; channels: JsonObject }

export function expansionsOf(reply: JsonObject, what: string): ExpansionRow[] {
  return arr(reply['expansions'], `${what}: the deep show reply's expansions`).filter(isObject).map((e) => ({
    instance: String(e['instance']),
    kind: String(e['kind']),
    derived: obj(e['derived'], `${what}: derived items of ${String(e['instance'])}`) as Record<string, JsonObject>,
    channels: isObject(e['channels']) ? e['channels'] : {},
  }));
}

const withoutLayer = ({ layer: _layer, ...rest }: JsonObject): JsonObject => rest;

export function writtenByHand(doc: JsonObject, rows: ExpansionRow[]): JsonObject {
  const items: Record<string, JsonValue> = { ...obj(doc['items'], 'the math@1 document\'s items') };
  const channels: JsonObject = { ...(isObject(doc['channels']) ? doc['channels'] : {}) };
  for (const row of rows) {
    const carries = Object.values(row.derived).some((d) => d['parent'] === row.instance);
    const instance = items[row.instance];
    if (carries && isObject(instance)) {
      const { params: _params, ...rest } = instance;
      items[row.instance] = { ...rest, kind: 'group@1' };
    } else {
      delete items[row.instance];
    }
    for (const [id, derived] of Object.entries(row.derived)) items[id] = withoutLayer(derived);
    Object.assign(channels, row.channels);
  }
  return {
    ...doc, title: 'The same parabola, its expansion written by hand', description: 'Every item math.axes and math.plot expand into, written out, with the same key.',
    items, ...(Object.keys(channels).length ? { channels } : {}),
  };
}

export const ramp = (target: string, from: number, to: number): JsonObject =>
  ({ target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: to, interp: 'linear' } } });

export function widenXScale(rows: ExpansionRow[]): JsonObject {
  const ax = rows.find((r) => r.instance === 'ax');
  expect(ax, `the reply holds the expansion of ax; instances: ${rows.map((r) => r.instance).join(', ')}`).toBeDefined();
  const scales = Object.entries(ax!.derived).filter(([, d]) => d['kind'] === 'scale@1');
  expect(scales.length, `math.axes expands to two scale@1 items: ${brief(scales.map(([id]) => id))}`).toBe(2);
  const x = scales.find(([id]) => /x/i.test(id.replace(/^ax/, ''))) ?? scales[0]!;
  const domain = isObject(x[1]['params']) ? x[1]['params']['domain'] : undefined;
  expect(Array.isArray(domain) && domain.length === 2 && domain.every((v) => typeof v === 'number'), `the x scale ${x[0]} has a numeric two-ended domain: ${brief(domain ?? null)}`).toBe(true);
  return { xlo: ramp(`items/${x[0]}/params/domain/0`, -3, -5), xhi: ramp(`items/${x[0]}/params/domain/1`, 3, 5) };
}

export function presentedClean(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${brief(reply, 3000)}`).toBe('presented');
  expect(errors(reply), `${what} raises no error`).toEqual([]);
}

export function documentsPair(bin: string, folder: string, root: string): { math: JsonObject; hand: JsonObject; rows: ExpansionRow[] } {
  const packs = packsIn(root);
  const [first] = run(bin, scenario(folder, [present(MATH_DOC, mathDoc())], { packs }));
  presentedClean(first!, 'the still math@1 document');
  const math = mathDoc(widenXScale(expansionsOf(first!, 'the still math@1 document')));
  const [keyed] = run(bin, scenario(folder, [present(MATH_DOC, math)], { packs }));
  presentedClean(keyed!, 'the math@1 document with its x scale keyed');
  const rows = expansionsOf(keyed!, 'the keyed math@1 document');
  expect(rows.map((r) => r.kind).sort(), 'the document expands one math.axes and one math.plot').toEqual(['math.axes@1', 'math.plot@1']);
  return { math, hand: writtenByHand(math, rows), rows };
}

export interface RanNode { operator: string; item: string; kind: string }

export function ranNodes(reply: JsonObject, what: string): RanNode[] {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  return arr(reply['nodes'], `${what}: nodes`).filter(isObject).filter((n) => n['run'] === 'ran')
    .map((n) => ({ operator: String(n['operator']), item: String(n['item'] ?? ''), kind: String(n['kind'] ?? '') }));
}

export function workBeyond(math: RanNode[], hand: RanNode[]): string[] {
  const left = new Map<string, number>();
  for (const n of hand) left.set(`${n.operator} ${n.item}`, (left.get(`${n.operator} ${n.item}`) ?? 0) + 1);
  const extra: string[] = [];
  for (const n of math) {
    const key = `${n.operator} ${n.item}`;
    const count = left.get(key) ?? 0;
    if (count > 0) left.set(key, count - 1);
    else extra.push(`${n.operator} ran for ${n.item || 'no item'}${n.kind ? ` (recipe ${n.kind})` : ''}, which the expansion written by hand doesn't run`);
  }
  return extra;
}

export const FLICKS = 705_600_000;
export const evalAt = (doc: string, seconds: number): JsonObject => ({ call: 'eval', doc, t: Math.round(seconds * FLICKS) });

export const framesCall = (doc: string, count: number): JsonObject => ({ call: 'frames', doc, count, from: 0, step: FLICKS / FPS });

export function frameTimes(reply: JsonObject, count: number, what: string): number[] {
  const frames = arr(reply['frames'], `${what}: frames ${brief(reply, 600)}`).filter(isObject);
  expect(frames.length, `${what}: every frame is reported`).toBe(count);
  return frames.map((f, k) => {
    const ms = num(f['frame_ms'], `${what}: frame ${k}'s frame_ms`);
    expect(Number.isFinite(ms) && ms >= 0, `${what}: frame ${k}'s frame_ms is a time`).toBe(true);
    return ms;
  });
}

export const quantile = (values: number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]!;
};

export interface Side { math: number[]; hand: number[] }

export function timedRun(bin: string, folder: string, root: string, docs: { math: JsonObject; hand: JsonObject }, mathFirst: boolean): Side {
  const order: [string, JsonObject][] = mathFirst ? [[MATH_DOC, docs.math], [HAND_DOC, docs.hand]] : [[HAND_DOC, docs.hand], [MATH_DOC, docs.math]];
  const calls: JsonObject[] = [
    ...order.map(([id, d]) => present(id, d)),
    ...order.flatMap(([id]) => [framesCall(id, WARM_FRAMES), framesCall(id, TIMED_FRAMES)]),
  ];
  const replies = run(bin, scenario(folder, calls, { packs: packsIn(root) }));
  replies.slice(0, 2).forEach((r, k) => presentedClean(r, order[k]![0] === MATH_DOC ? 'the math@1 document' : 'its expansion written by hand'));
  const timed = (k: number): number[] => frameTimes(replies[2 + 2 * k + 1]!, TIMED_FRAMES, order[k]![0] === MATH_DOC ? 'the math@1 document' : 'its expansion written by hand');
  const [a, b] = [timed(0), timed(1)];
  return mathFirst ? { math: a, hand: b } : { math: b, hand: a };
}

export interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }) => JsonObject;
}

export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

export const load = (): number => loadavg()[0]!;
