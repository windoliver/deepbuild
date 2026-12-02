import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { DEFAULT_CALIPER, bounds, type Spread } from './cards.ts';
import { cross, distance, dot, length, placed, reachOf, scale, sub, type Card, type Frame, type P2, type P3 } from './folds.ts';
import { readSheet, type Sheet } from './sheets.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 7_200_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TMP = tmpdir();

function redact(text: string): string {
  const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${TMP}`, '<tmp>'], [TMP, '<tmp>'], [homedir(), '~']];
  return swaps.reduce((out, [from, to]) => (from ? out.split(from).join(to) : out), text);
}
export const shown = (v: JsonValue | undefined, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const fmt = (n: number): string => (Math.abs(n - Math.round(n)) < 5e-4 ? String(Math.round(n) + 0) : n.toFixed(3));
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).map(redact).join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${redact(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${redact(reason)}; this is not a pass`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const cargoArgs = (release: boolean): string[] => ['build', '--locked', ...(release ? ['--release'] : []), '--bin', SHOW, '--no-default-features', '--features', 'full'];

interface Built { path: string; error: string }
function build(dir: string, release: boolean): Built {
  const args = cargoArgs(release);
  const made = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (made.error) return { path: '', error: `cargo could not run: ${redact(made.error.message)}` };
  if (made.status !== 0) {
    const tail = made.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000);
    return { path: '', error: `cargo ${args.join(' ')} failed:\n${redact(tail)}` };
  }
  const path = join(dir, release ? `${SHOW}-release` : SHOW);
  copyFileSync(join(targetDir(), release ? 'release' : 'debug', SHOW), path);
  return { path, error: '' };
}

export interface Show { debug: () => string; release: () => string; folder: () => string }
export function useShow(): Show {
  let dir = '';
  let debug: Built | null = null;
  let release: Built | null = null;
  let folders = 0;
  beforeAll(() => {
    dir = mkdtempSync(join(TMP, 'deep-829-'));
    debug = build(dir, false);
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const use = (made: Built | null, isRelease: boolean): string => {
    expect(made, 'the file built deep-show before its tests').not.toBeNull();
    expect(made!.error, `deep-show builds: cargo ${cargoArgs(isRelease).join(' ')}`).toBe('');
    return made!.path;
  };
  return {
    debug: () => use(debug, false),
    release: () => { release ??= build(dir, true); return use(release, true); },
    folder: () => { const made = join(dir, `run-${++folders}`); mkdirSync(made); return made; },
  };
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: pop-ups', process: { pid: 4100, start: 1_000 } } as const;
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB829D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB829C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB829Q', n)}`;

export interface Claimed { doc: string; check: JsonObject }
export function scenario(evidence: string, docs: readonly string[], calls: JsonObject[], claimed: readonly Claimed[] = []): JsonObject {
  const panelOf = (k: number): string => (k === 0 ? 'main' : `side-${k}`);
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES,
    panels: Object.fromEntries([['main', { rect: [0, 0, 1280, 720] }], ...docs.slice(1).map((_, k) => [panelOf(k + 1), { rect: [0, 720, 640, 360] }])]),
    docs: Object.fromEntries(docs.map((d, k) => [d, { panel: panelOf(k) }])),
    claims: Object.fromEntries(claimed.map((c, k) => [claimId(k + 1), { session: ALPHA.id, deliverables: [c.doc], requirements: [{ id: reqId(k + 1), check: c.check }] }])),
    calls,
  };
}

export function run(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (ran.error) throw Error(redact(`${what}: ${SHOW} run: ${ran.error.message}`));
  expect(ran.status, `${what}: ${SHOW} run exits 0 (${ran.signal ?? 'no signal'}); stdout: ${redact(ran.stdout.slice(0, 1500))}; stderr: ${redact(ran.stderr.slice(-3000))}`).toBe(0);
  const lines = ran.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: ${SHOW} run answers the scenario: ${shown(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'the calls').length);
  return replies;
}

export const show = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] });
export const verdict = (claim: number): JsonObject => ({ call: 'verdict', claim: claimId(claim) });
export const seconds = (angle: number): string => `${angle}s`;
export const posesAt = (doc: string, items: string[], angle: number): JsonObject => ({ call: 'geometry', doc, items, t: seconds(angle) });
export const play = (doc: string): JsonObject => ({ call: 'play', doc, display_hz: 60, to: 705_600_000 });

function raisedBy(reply: JsonObject): JsonObject[] {
  return [...(Array.isArray(reply['notices']) ? reply['notices'] : []), ...(Array.isArray(reply['issues']) ? reply['issues'] : [])].filter(isObject);
}
export function presented(reply: JsonObject, what: string): void {
  const skipped = raisedBy(reply).filter((n) => n['code'] === 'unknown_kind' || n['code'] === 'module_missing');
  expect(skipped.map((n) => shown(n, 300)), `${what}: this build knows the popup module and its kinds`).toEqual([]);
  expect(reply['outcome'], `${what} is presented: ${shown(reply, 3000)}`).toBe('presented');
}
export const errorsOf = (reply: JsonObject): JsonObject[] => raisedBy(reply).filter((i) => i['severity'] === 'error');

function field(o: JsonObject, name: string): JsonValue | undefined {
  if (name in o) return o[name];
  const actual = o['actual'];
  return isObject(actual) ? actual[name] : undefined;
}
export function idsOf(issue: JsonObject): string[] {
  const v = field(issue, 'ids');
  const list = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return [...new Set(list.map((s) => s.split('#')[0]!))].sort();
}
export interface Issue { code: string; severity: string; ids: string[]; raw: JsonObject }
export interface Row { result: string; issues: Issue[]; raw: JsonObject }
export function rowOf(v: JsonObject, claim: number, what: string): Row {
  const rows = Array.isArray(v['requirements']) ? v['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === reqId(claim));
  expect(raw, `${what}: the verdict has a row for its requirement: ${shown(v)}`).toBeDefined();
  const issues = (Array.isArray(raw!['issues']) ? raw!['issues'] : []).filter(isObject).map((o) => ({ code: String(o['code']), severity: String(o['severity']), ids: idsOf(o), raw: o }));
  return { result: String(raw!['result']), issues, raw: raw! };
}
export const raised = (row: Row): Issue[] => row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');
export function passes(row: Row, what: string): string[] {
  const failures = row.result === 'PASS' ? [] : [`${what} is ${row.result}, not PASS: ${shown(row.raw)}`];
  return [...failures, ...raised(row).map((i) => `${what} raises ${i.code} (${i.severity}) naming ${i.ids.join(', ') || 'nothing'}: ${shown(i.raw, 600)}`)];
}
export function sweepOf(issue: JsonObject): { swept: string | null; value: number | null; range: [number, number] | null } {
  const s = field(issue, 'sweep');
  const finite = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
  const range = isObject(s) && Array.isArray(s['range']) && s['range'].length === 2 && finite(s['range'][0]) && finite(s['range'][1]) ? [s['range'][0], s['range'][1]] as [number, number] : null;
  return { swept: isObject(s) && typeof s['control'] === 'string' ? s['control'] : null, value: isObject(s) && finite(s['value']) ? s['value'] : null, range };
}
export function measure(issue: JsonObject, name: string): number | null {
  const v = field(issue, name);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
export function timingOf(row: Row, key: string): number | null {
  const t = row.raw['timing'];
  const v = isObject(t) ? t[key] : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    const stripe = (x >> 4) % 2 === (y >> 4) % 2 ? 1 : 0.8;
    rows[at] = Math.round(r * stripe);
    rows[at + 1] = Math.round(g * stripe);
    rows[at + 2] = Math.round(b * stripe);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export const DPI = 300;
const INCH = 25.4;
const INKS: [number, number, number][] = [[214, 72, 60], [58, 124, 196], [234, 178, 52], [72, 160, 110], [150, 96, 180], [222, 130, 60]];
export function artPixels(card: Card, dpi: number): [number, number] {
  const [x0, y0, x1, y1] = bounds(card.outline);
  return [Math.ceil(((x1 - x0) / INCH) * dpi), Math.ceil(((y1 - y0) / INCH) * dpi)];
}
export function artDpi(card: Card, [wide, high]: [number, number]): number {
  const [x0, y0, x1, y1] = bounds(card.outline);
  return Math.min((wide * INCH) / (x1 - x0), (high * INCH) / (y1 - y0));
}

export interface Drawn { document: JsonObject; cards: Card[]; spreads: Spread[] }
export function popupDocument(title: string, spreads: Spread[], evidence: string, artDpiOf: (card: Card) => number = () => DPI, more: JsonObject = {}): Drawn {
  const items: JsonObject = {};
  const constraints: JsonObject = {};
  const channels: JsonObject = {};
  let order = 0;
  const put = (id: string, item: JsonObject): void => { items[id] = { id, name: id, order: `a${String(order++).padStart(4, '0')}`, ...item }; };
  for (const s of spreads) {
    put(s.id, { kind: 'spread@1', params: { pages: [...s.pages], size: [...s.size], angle: 0, ...(s.spineGap === undefined ? {} : { spine_gap: s.spineGap }) } });
    channels[`${s.id}-opens`] = { target: `items/${s.id}/params/angle`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '180s', value: 180, interp: 'linear' } } };
    for (const card of s.cards) {
      const front = putEvidence(evidence, png(...artPixels(card, artDpiOf(card)), INKS[order % INKS.length]!));
      put(card.id, {
        kind: 'card@1',
        params: {
          outline: card.outline, folds: card.folds.map((f) => ({ line: f.line, kind: f.kind })), tabs: card.tabs.map((t) => ({ path: t.path, to: t.to })), art: { front },
          ...(card.caliper === undefined ? {} : { paper: { caliper: card.caliper } }),
        },
      });
      constraints[`${card.id}-glue`] = { kind: 'glued', card: card.id, tabs: card.tabs.map((t) => ({ to: t.to, line: t.line })) };
    }
  }
  const document: JsonObject = {
    format: 1, profile: 'scene', title, description: `${title}, for the acceptance tests of issue 829.`, size: [640, 480],
    requires: { modules: { popup: '^1' } }, transport: { span: '200s' }, items, channels, constraints, ...more,
  };
  return { document, cards: spreads.flatMap((s) => s.cards), spreads };
}
export const caliperOf = (card: Card): number => card.caliper ?? DEFAULT_CALIPER;

export const FOLD_TOLERANCE: JsonObject = { sunk: 0.0001, touch: 0.0001, land: 0.0001 };
export const SAMPLES_EVERY_10_DEGREES = 19;
export function foldCheck(drawn: Drawn, samples = SAMPLES_EVERY_10_DEGREES): JsonObject {
  return {
    kind: 'geometry.audit', scope: 'scene', tolerance: FOLD_TOLERANCE,
    sweeps: Object.fromEntries(drawn.spreads.map((s) => [s.id, samples])),
    support: { floating: [...drawn.spreads.map((s) => s.id), ...drawn.cards.map((c) => c.id)] },
  };
}

function point3(v: JsonValue | undefined, what: string): P3 {
  const list = arr(v, what);
  expect(list.length, `${what} is [x, y, z]`).toBe(3);
  return [num(list[0], `${what}[0]`), num(list[1], `${what}[1]`), num(list[2], `${what}[2]`)];
}
function poseRow(reply: JsonObject, id: string, kind: string, what: string): JsonObject {
  const rows = Array.isArray(reply['items']) ? reply['items'].filter(isObject) : [];
  const row = rows.find((r) => r['id'] === id);
  expect(row, `${what}: the geometry reply holds a row for ${id}: ${shown(reply, 800)}`).toBeDefined();
  expect(row!['kind'], `${what}: ${id}'s row is a ${kind}: ${shown(row, 400)}`).toBe(kind);
  return row!;
}
export const cornersOf = (reply: JsonObject, card: string, what: string): P3[] =>
  arr(poseRow(reply, card, 'card@1', what)['corners'], `${what}: ${card}'s corners`).map((c, k) => point3(c, `${what}: ${card}'s corner ${k}`));

export const SAME_MM = 0.01;
export function frameOf(reply: JsonObject, s: Spread, angle: number, what: string): Frame {
  const row = poseRow(reply, s.id, 'spread@1', what);
  expect(Math.abs(num(row['angle'], `${what}: ${s.id}'s angle`) - angle), `${what}: ${s.id}'s angle channel reads ${shown(row['angle'])}°, keyed to ${angle}° at this time`).toBeLessThanOrEqual(1e-3);
  const pages = arr(row['pages'], `${what}: ${s.id}'s pages`).map((page, p) => arr(page, `${what}: page ${p}`).map((c, k) => point3(c, `${what}: page ${p} corner ${k}`)));
  expect(pages.map((p) => p.length), `${what}: ${s.id} has two pages of four corners each`).toEqual([4, 4]);
  const [[leftOuterTop, gutterTop, gutterBottom, leftOuterBottom], [rightGutterTop, rightOuterTop, rightOuterBottom, rightGutterBottom]] = pages as [[P3, P3, P3, P3], [P3, P3, P3, P3]];
  const [pageWidth, height] = [s.size[0] / 2, s.size[1]];
  const sides: [string, number, number][] = [
    ['the two pages share the gutter\'s top end', distance(gutterTop, rightGutterTop), 0], ['the two pages share the gutter\'s bottom end', distance(gutterBottom, rightGutterBottom), 0],
    ['the gutter is the spread\'s height', distance(gutterTop, gutterBottom), height], ['the left page\'s top edge is half the spread\'s width', distance(leftOuterTop, gutterTop), pageWidth],
    ['the right page\'s top edge is half the spread\'s width', distance(rightOuterTop, rightGutterTop), pageWidth], ['the left page\'s fore edge is the spread\'s height', distance(leftOuterTop, leftOuterBottom), height],
    ['the right page\'s fore edge is the spread\'s height', distance(rightOuterTop, rightOuterBottom), height], ['the left page is a rectangle', distance(leftOuterBottom, gutterTop), Math.hypot(pageWidth, height)],
    ['the right page is a rectangle', distance(rightOuterBottom, rightGutterTop), Math.hypot(pageWidth, height)],
  ];
  none(sides.filter(([, got, want]) => Math.abs(got - want) > SAME_MM).map(([name, got, want]) => `${name}: ${fmt(got)} mm, want ${fmt(want)} mm`), `${what}: ${s.id}'s pages at ${angle}°, in mm`);
  const frame: Frame = { origin: gutterTop, down: scale(sub(gutterBottom, gutterTop), 1 / height), left: scale(sub(leftOuterTop, gutterTop), 1 / pageWidth), right: scale(sub(rightOuterTop, gutterTop), 1 / pageWidth) };
  const opened = (Math.acos(Math.max(-1, Math.min(1, dot(frame.left, frame.right)))) * 180) / Math.PI;
  expect(Math.abs(opened - angle), `${what}: ${s.id}'s pages stand ${fmt(opened)}° apart at the gutter, want ${angle}°`).toBeLessThanOrEqual(0.01);
  return frame;
}
export function offThePages(frame: Frame, points: P3[]): number {
  const normal = cross(frame.down, frame.left);
  return Math.max(...points.map((p) => Math.abs(dot(sub(p, frame.origin), normal)) / length(normal)));
}
export const closedForm = (card: Card, s: Spread, angle: number, frame: Frame): P3[] => card.outline.map((corner) => placed(frame, reachOf(card.mechanism, s.size[0] / 2, corner, angle)));
export function offTheClosedForm(card: Card, s: Spread, angle: number, frame: Frame, got: P3[]): string[] {
  if (got.length !== card.outline.length) return [`card ${card.id}: at ${angle}° it has ${got.length} evaluated corners, its outline ${card.outline.length}`];
  const want = closedForm(card, s, angle, frame);
  return want.flatMap((p, k) => (distance(p, got[k]!) <= SAME_MM ? [] : [`card ${card.id}: at ${angle}° corner ${k} (${card.outline[k]!.map(fmt).join(', ')} on the flat card) is ${fmt(distance(p, got[k]!))} mm from the closed form`]));
}

export interface Receipt { sheets: { pieces: { card: string; at: P2; rotation: number }[] }[]; order: string[]; art: { card: string; dpi: number }[]; raw: JsonObject }
export const dieline = (doc: string, out: string, options: JsonObject = {}): JsonObject => ({ call: 'export', doc, out, video: { codec: 'dieline' }, dieline: options });
export function receiptOf(reply: JsonObject, what: string): Receipt {
  expect(reply['outcome'], `${what} is exported: ${shown(reply, 3000)}`).toBe('exported');
  const raw = obj(reply['receipt'], `${what}: receipt`);
  const sheets = arr(raw['sheets'], `${what}: receipt.sheets`).map((s, k) => ({
    pieces: arr(obj(s, `${what}: sheets[${k}]`)['pieces'], `${what}: sheets[${k}].pieces`).map((p, j) => {
      const piece = obj(p, `${what}: sheets[${k}].pieces[${j}]`);
      const at = arr(piece['at'], `${what}: sheets[${k}].pieces[${j}].at`);
      expect(typeof piece['card'], `${what}: sheets[${k}].pieces[${j}].card is a card's ID`).toBe('string');
      expect([0, 90, 180, 270], `${what}: sheets[${k}].pieces[${j}].rotation`).toContain(piece['rotation']);
      return { card: piece['card'] as string, at: [num(at[0], 'at[0]'), num(at[1], 'at[1]')] as P2, rotation: piece['rotation'] as number };
    }),
  }));
  const order = arr(raw['order'], `${what}: receipt.order`).map((c) => String(c));
  const art = arr(raw['art'], `${what}: receipt.art`).map((a, k) => { const o = obj(a, `${what}: art[${k}]`); return { card: String(o['card']), dpi: num(o['dpi'], `${what}: art[${k}].dpi`) }; });
  return { sheets, order, art, raw };
}
export function refusedExport(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is not exported: ${shown(reply, 2000)}`).not.toBe('exported');
  expect(typeof reply['outcome'], `${what} answers with an outcome: ${shown(reply, 2000)}`).toBe('string');
  return reply;
}
export function mentions(value: JsonValue | undefined, id: string): boolean {
  if (typeof value === 'string') return value === id || value.split('#')[0] === id;
  if (Array.isArray(value)) return value.some((v) => mentions(v, id));
  return isObject(value) && Object.entries(value).some(([k, v]) => k !== 'why' && k !== 'what' && k !== 'fix' && mentions(v, id));
}
export function numbersNamed(value: JsonValue | undefined, name: string): number[] {
  if (Array.isArray(value)) return value.flatMap((v) => numbersNamed(v, name));
  if (!isObject(value)) return [];
  const own = value[name];
  return [...(typeof own === 'number' && Number.isFinite(own) ? [own] : []), ...Object.values(value).flatMap((v) => numbersNamed(v, name))];
}

export function filesUnder(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => statSync(join(folder, name)).isFile()).sort();
}
export function sheetFiles(out: string, what: string): { sheets: Sheet[]; orderPage: Sheet; names: string[] } {
  expect(existsSync(out) && statSync(out).isDirectory(), `${what}: with format svg, out is a folder of one SVG per sheet and the order page`).toBe(true);
  const names = filesUnder(out).filter((name) => name.endsWith('.svg'));
  expect(names.length, `${what}: the folder holds at least one sheet and the order page, got ${names.join(', ') || 'no SVG'}`).toBeGreaterThanOrEqual(2);
  const read = names.map((name) => {
    try { return readSheet(readFileSync(join(out, name), 'utf8'), (beside) => readFileSync(join(out, dirname(name), beside))); } catch (e) { return expect.fail(`${what}: ${name}: ${redact((e as Error).message)}`); }
  });
  return { sheets: read.slice(0, -1), orderPage: read[read.length - 1]!, names };
}

export const SHEET_MM: Record<string, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] };
export const DIELINE_DEFAULTS = { sheet: 'a4', margin: 6, bleed: 3, dpi: DPI, format: 'pdf' } as const;

export const load = (): number => loadavg()[0]!;
interface Bench { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject; validateBudgets: (current: unknown, base: unknown) => void }
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const b = await bench();
  return b.judgeLimit({ limit, runs, fingerprint: b.fingerprint(), loads });
}
export async function timingProblem(): Promise<string> {
  const now = load();
  const v = await judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
export async function validateBudgets(current: JsonObject, base: JsonObject): Promise<void> {
  (await bench()).validateBudgets(current, base);
}

export function snapshotOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${shown(reply, 600)}`).toBe('evaluated');
  const list = arr(reply['snapshots'], `${what}: snapshots`);
  expect(list.length, `${what}: one snapshot of the frame`).toBe(1);
  const hash = obj(list[0], `${what}: snapshots[0]`)['sha256'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: snapshots[0].sha256, got ${shown(hash)}`).toBe(true);
  const path = join(evidence, (hash as string).slice(0, 2), (hash as string).slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the frame ${String(hash)}`).toBe(true);
  return readFileSync(path);
}
export function pngSizeOf(file: Buffer, what: string): [number, number] {
  expect(file.length >= 24 && file.readUInt32BE(0) === 0x89504e47 && file.toString('latin1', 12, 16) === 'IHDR', `${what} is a PNG`).toBe(true);
  return [file.readUInt32BE(16), file.readUInt32BE(20)];
}
export function apng(frames: Buffer[], delayMs: number): Buffer {
  const u32 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
  const chunk = (type: string, body: Buffer): Buffer => { const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]); return Buffer.concat([u32(body.length), typed, u32(crc32(typed))]); };
  const chunksOf = (file: Buffer): { type: string; body: Buffer }[] => {
    const out: { type: string; body: Buffer }[] = [];
    for (let at = 8; at < file.length;) { const n = file.readUInt32BE(at); out.push({ type: file.toString('latin1', at + 4, at + 8), body: file.subarray(at + 8, at + 8 + n) }); at += 12 + n; }
    return out;
  };
  const header = chunksOf(frames[0]!).find((c) => c.type === 'IHDR')!.body;
  const parts: Buffer[] = [frames[0]!.subarray(0, 8), chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  let sequence = 0;
  frames.forEach((frame, f) => {
    const delay = Buffer.alloc(4);
    delay.writeUInt16BE(delayMs, 0);
    delay.writeUInt16BE(1000, 2);
    parts.push(chunk('fcTL', Buffer.concat([u32(sequence++), header.subarray(0, 8), u32(0), u32(0), delay, Buffer.from([0, 0])])));
    for (const c of chunksOf(frame)) if (c.type === 'IDAT') parts.push(f === 0 ? chunk('IDAT', c.body) : chunk('fdAT', Buffer.concat([u32(sequence++), c.body])));
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
