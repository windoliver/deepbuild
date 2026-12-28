import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Fields = Record<string, any>;

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  pair: 'AC1 #5715.b7d0ba8e',
  facts: 'AC2 #5715.dfbd513d',
  twin: 'AC3 #5715.ca2003bf',
} as const;

export const KEEPS_LAST_LOOK = 'keeps_last_look';

const VERDICT = 'verdict:01JB5715000000000000000001';
const SESSION = 'sess-alpha';
const SIZE = [320, 240];
export const OTHER_DOC = '01JB57150A0000000000000001';
export const LAMP_DOC = '01JB57150B0000000000000002';

const shown = (value: unknown, at = 900): string => (JSON.stringify(value) ?? 'nothing').slice(0, at);

export function blocked(why: string): never {
  expect.fail(`BLOCKED: ${why}; this is not a pass`);
}

const made: string[] = [];
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5715-'));
  made.push(dir);
  return dir;
}

let show = '';
export function buildDeepShow(): void {
  const args = ['build', '--locked', '--bin', 'deep-show'];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-2000)}`);
  show = join(scratch(), 'deep-show');
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), show);
}

type Rgb = [number, number, number];
const bytes = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const linear = (hex: string): Rgb => bytes(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Rgb;
function oklab(hex: string): Rgb {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export const apart = (a: string, b: string): number => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]!));
function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((hex) => { const [r, g, bl] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; }) as [number, number];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const STATUS = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#8e3f02', inconclusive: '#746600',
  running: '#0063b8', needs_you: '#b06204', stale: '#028074', idle: '#636464',
};
const GLYPHS = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const COLORS = { paper: '#ffffff', coal: '#1b1d22', stone: '#b9bcc2', glow: '#f0d070' };
const ROLES = { ground: 'paper', ink: 'coal', floor: 'stone', lamp: 'glow' };
const MIN_DISTANCE = 0.1;
const MONO = { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false };
const UNSHIPPED = { family: 'Marginalia', file: 'Marginalia-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false };

export interface Look { id: string; status: typeof STATUS; fonts: Record<string, typeof MONO> }
const look = (id: string, status: Partial<typeof STATUS> = {}, fonts: Look['fonts'] = {}): Look =>
  ({ id, status: { ...STATUS, ...status }, fonts: { mono: MONO, ...fonts } });

export const RESOLVES = look('porch-one');
export const NEAR_PAIR = look('porch-two', { stale: '#326c6f' });
export const WEAK_LABEL = look('porch-three', { inconclusive: '#c8509a' });
export const LOST_FONT = look('porch-four', {}, { marginalia: UNSHIPPED });

export function brokenRules({ status, fonts }: Look): string[] {
  const states = Object.entries(status);
  const roles = Object.entries(ROLES).filter(([role]) => role !== 'ground').map(([role, name]) => [role, COLORS[name as keyof typeof COLORS]] as const);
  return [
    ...states.filter(([, c]) => contrast(c, COLORS.paper) < 3).map(([state]) => `${state} on the ground`),
    ...states.filter(([, c]) => Math.max(contrast(c, COLORS.paper), contrast(c, COLORS.coal)) < 4.5).map(([state]) => `a label on ${state}`),
    ...states.flatMap(([a, ca], i) => states.slice(i + 1).filter(([, cb]) => apart(ca, cb) < MIN_DISTANCE).map(([b]) => `${a} beside ${b}`)),
    ...roles.flatMap(([role, c]) => states.filter(([, s]) => apart(c, s) < MIN_DISTANCE).map(([state]) => `${role} beside ${state}`)),
    ...Object.entries(fonts).filter(([, f]) => !existsSync(join(REPO, 'crates/deep-text/fonts', f.file))).map(([name]) => `the font ${name}`),
  ];
}

function store(evidence: string, value: Json): string {
  const text = Buffer.from(JSON.stringify(value));
  const sha = createHash('sha256').update(text).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), text);
  return sha;
}

function storeLook(evidence: string, { id, status, fonts }: Look): string {
  return store(evidence, {
    id, format: 1, basis: 'drawing', license: 'Apache-2.0', description: 'A porch by day.',
    palette: COLORS, roles: ROLES, themes: { light: {}, dark: {} }, fonts,
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: MIN_DISTANCE,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  });
}

const box = (id: string, name: string, order: string, size: number[], pos: number[], role: string): Json =>
  ({ id, name, order, kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });

function lampOnAFloor(evidence: string, named: Look): Json {
  const license = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
  return {
    format: 1, profile: 'scene', title: 'A lamp on a floor', description: 'A lamp on a floor, its badge bound to a verdict.',
    size: SIZE, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } },
    look: { asset: `${named.id}@1` }, assets: { [named.id]: { sha256: storeLook(evidence, named), license } },
    status_bindings: { 'lamp-state': { target: 'items/lamp/params/paint/badge', source: VERDICT } },
    items: {
      cam: { id: 'cam', name: 'Camera', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2.4, 6], target: [0, 0.6, 0], fov: 40 } },
      floor: box('floor', 'Floor', 'a1', [8, 0.1, 8], [0, -0.05, 0], 'floor'),
      lamp: box('lamp', 'Lamp', 'a2', [1.2, 1.2, 1.2], [0, 0.6, 0], 'lamp'),
      sun: { id: 'sun', name: 'Sun', order: 'a3', kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false }, at: { rot: [-40, 20, 0] } },
    },
  };
}

export interface Reply { outcome: string; issues: Fields[]; raw: Fields }

export function showInOrder(shows: { doc: string; look: Look }[], planted?: string): Reply[] {
  if (process.platform !== 'darwin') blocked(`a 3D revision draws on macOS's Metal device, and this is ${process.platform}`);
  const evidence = scratch();
  const docs = [...new Set(shows.map((s) => s.doc))];
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1000 } } },
    panels: Object.fromEntries(docs.map((doc) => [`panel-${doc}`, { rect: [0, 0, 1280, 800] }])),
    docs: Object.fromEntries(docs.map((doc) => [doc, { panel: `panel-${doc}` }])),
    record: { [VERDICT]: { session: null, state: 'pass' } },
    calls: shows.map((s) => ({ call: 'deep_show', session: SESSION, doc: s.doc, document: lampOnAFloor(evidence, s.look), t: '0s', size: SIZE, include: ['issues', 'pixels'] })),
    ...(planted === undefined ? {} : { planted }),
  };
  const run = spawnSync(show, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  const line = `${run.stdout ?? ''}`.split('\n').find(Boolean);
  const answer = line === undefined ? null : JSON.parse(line) as Fields;
  if (answer?.['ok'] !== true || !Array.isArray(answer['replies']) || answer['replies'].length !== shows.length) {
    blocked(`deep-show run${planted === undefined ? '' : ` with planted ${planted}`} answered ${answer ? shown(answer) : `nothing, exit ${run.status ?? run.signal}: ${`${run.stderr ?? ''}`.slice(-900)}`}`);
  }
  return (answer['replies'] as Fields[]).map((raw) => {
    if (/"(unsupported_platform|gpu_unavailable|no_device)"/.test(JSON.stringify(raw))) blocked(`this machine can't draw a 3D frame: ${shown(raw)}`);
    return { outcome: String(raw['outcome']), issues: Array.isArray(raw['issues']) ? raw['issues'] as Fields[] : [], raw };
  });
}

export function needFixture(refused: Look, rule: string): void {
  const broken = brokenRules(refused);
  if (broken.join() !== rule) blocked(`the look ${refused.id} breaks [${broken.join(', ')}], not only ${rule}`);
}

export function needControlDrawn(reply: Reply): void {
  const broken = brokenRules(RESOLVES);
  if (broken.length > 0) blocked(`the control's look breaks ${broken.join(', ')}`);
  const drew = reply.outcome === 'presented' && (reply.raw['snapshots'] ?? []).length === 1 && !JSON.stringify(reply.raw['notices'] ?? []).includes('snapshot_blank');
  if (!drew || reply.issues.some((i) => i['severity'] === 'error')) blocked(`the same document in a look that resolves isn't drawn: ${shown(reply.raw)}`);
}

export const atLook = (reply: Reply): Fields[] => reply.issues.filter((i) => i['path'] === 'look/asset');
export const names = (issue: Fields, word: string): boolean => new RegExp(`(^|[^a-z_])${word}([^a-z_]|$)`, 'i').test(JSON.stringify(issue));
const numbersIn = (issue: Fields): number[] => (JSON.stringify(issue).match(/(?<![\w.])\d+(?:\.\d+)?(?![\w.]*[a-z_])/gi) ?? []).map(Number);
const namesItemsRole = (issue: Fields): boolean =>
  /items\/[^"\s]*\/role\b/.test(JSON.stringify(issue)) || (`${issue['path']}`.startsWith('items/') && names(issue, 'role'));

const NEAR_PAIR_APART = apart(NEAR_PAIR.status.stale, NEAR_PAIR.status.idle);
const sameEverywhere = (reply: Reply): string => JSON.stringify(reply.issues);

export function pairFailures(first: Reply, after: Reply): { missing: string[]; itemsRole: string[]; differs: string[] } {
  const both = [['shown first', first], ['shown after another document', after]] as const;
  const missing = both.filter(([, r]) => !atLook(r).some((i) => names(i, 'stale') && names(i, 'idle') && numbersIn(i).some((n) => Math.abs(n - NEAR_PAIR_APART) <= 0.005)))
    .map(([when, r]) => `${when}: ${r.outcome}, with no issue at look/asset naming stale, idle and their distance ${NEAR_PAIR_APART.toFixed(3)}: ${shown(r.issues)}`);
  const presented = both.filter(([, r]) => r.outcome === 'presented').map(([when]) => `${when}: presented, though its look can't be resolved`);
  const itemsRole = both.flatMap(([when, r]) => r.issues.filter(namesItemsRole).map((i) => `${when}: an issue names an item's role: ${shown(i)}`));
  const differs = first.outcome === after.outcome && sameEverywhere(first) === sameEverywhere(after) ? []
    : [`shown first: ${first.outcome} ${shown(first.issues)}; shown after another document: ${after.outcome} ${shown(after.issues)}`];
  return { missing: [...missing, ...presented], itemsRole, differs };
}

export function showNearPairBothWays(planted?: string): ReturnType<typeof pairFailures> {
  needFixture(NEAR_PAIR, 'stale beside idle');
  const [first] = showInOrder([{ doc: LAMP_DOC, look: NEAR_PAIR }], planted);
  const [other, after] = showInOrder([{ doc: OTHER_DOC, look: RESOLVES }, { doc: LAMP_DOC, look: NEAR_PAIR }], planted);
  needControlDrawn(other!);
  return pairFailures(first!, after!);
}
