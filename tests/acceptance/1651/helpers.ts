import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const FIXTURES = join(SUITE, 'fixtures');
export const MINUTES = 60_000;

export const AC = {
  sizes: 'AC1 #1651.6a198652',
  overlap: 'AC2 #1651.d09b52b2',
  keys: 'AC3 #1651.353c4a66',
  canvas: 'AC4 #1651.f859594c',
  floor: 'AC5 #1651.e55300d5',
  shown: 'AC6 #1651.c937af9e',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const REFERENCE = { width: 1512, height: 982 } as const;
export const ROLES: Record<string, number> = { small: 11, body: 13, title: 15 };
export const FLOOR = 10;
export const BIG = 1.5;
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const SCALE_ACTIONS = { bigger: 'Bigger', smaller: 'Smaller', actual: 'Actual Size' } as const;
export const ISSUE_KEYS: Record<string, readonly string[]> = { Bigger: ['cmd-=', 'cmd-+', 'cmd-shift-='], Smaller: ['cmd--'], 'Actual Size': ['cmd-0'] };

export const RECORD = join(FIXTURES, 'pages.events.jsonl');
export const FIGURE = join(FIXTURES, 'figure.doc.json');
export const HEADER = '01QAHEAD000000000000000001';
export const CHOICE = 'ask:01QAASK0000000000000000006';
export const NEEDS_YOU = 'deepbuild/needs-you';
export const SESSION_PAGE = 'deepbuild/session';
export const SIDEBAR = 'deepbuild/sidebar';
export const CARD = 'question card';
export const FLICKS = 705_600_000;

const made: string[] = [];
export function tempDir(prefix = 'da1651-'): string {
  const dir = realpathSync(mkdtempSync(join('/tmp', prefix)));
  made.push(dir);
  return dir;
}
const owned = new Set<ChildProcess>();
const alive = (c: ChildProcess): boolean => c.exitCode === null && c.signalCode === null;
export async function cleanup(): Promise<void> {
  for (const child of owned) if (alive(child)) child.kill('SIGTERM');
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const child of owned) if (alive(child)) child.kill('SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home: string, extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|OTEL_)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C', NO_COLOR: '1', TZ: 'UTC' });
  for (const [key, value] of Object.entries(extra)) if (value !== undefined) env[key] = value;
  return env;
}

const BIN = join(tmpdir(), `da1651-bin-${userInfo().uid}`);
function cargo(args: string[]): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn('cargo', ['build', '--locked', '-q', ...args], { cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, stdio: ['ignore', 'ignore', 'pipe'] });
    owned.add(child);
    let err = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-3000); });
    child.on('close', (code) => { owned.delete(child); if (code !== 0) blocked(`cargo build ${args.join(' ')} failed: ${err}`); resolve(); });
  });
}
let drives: Promise<{ plain: string; plants: string }> | undefined;
export function driveBinaries(): Promise<{ plain: string; plants: string }> {
  if (process.platform !== 'darwin') return Promise.resolve(blocked(`the replica draws on macOS only; this is ${process.platform}`));
  drives ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const built = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive');
    await cargo(['-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']);
    const plants = join(BIN, 'deep-drive-plants');
    copyFileSync(built, plants);
    await cargo(['-p', 'deep-replica', '--bin', 'deep-drive']);
    const plain = join(BIN, 'deep-drive-plain');
    copyFileSync(built, plain);
    return { plain, plants };
  })();
  return drives;
}

export interface SNode { role: string; name: string | null; value: unknown; id?: string | null; bounds: number[]; children: SNode[] }
export interface Run { text: string; bounds: number[]; size: number }
export interface View { name: string; bounds: number[] }
export interface Snapshot { window: { size: number[]; scale: number }; tree: SNode; items: unknown; runs?: unknown; views?: unknown }
export const flat = (n: SNode, into: SNode[] = []): SNode[] => { into.push(n); for (const c of n.children ?? []) flat(c, into); return into; };

export class Drive {
  private buffer = '';
  private readonly waiting: ((line: Record<string, any>) => void)[] = [];
  private exited = false;
  private err = '';
  t = 0;
  private constructor(readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Record<string, any>;
        try { parsed = JSON.parse(line) as Record<string, any>; } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  static async start(o: { plant?: string | undefined; home: string }): Promise<Drive> {
    const bins = await driveBinaries();
    const out = join(tempDir(), 'out');
    mkdirSync(out, { recursive: true });
    const child = spawn(o.plant ? bins.plants : bins.plain, ['--out', out], { cwd: REPO, env: childEnv(o.home, { DEEP_HUB_PLANT: o.plant }), stdio: ['pipe', 'pipe', 'pipe'] });
    owned.add(child);
    const drive = new Drive(child);
    const ready = await drive.next(10 * MINUTES);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${JSON.stringify(ready).slice(0, 300)} ${drive.err.slice(-600)}`);
    return drive;
  }
  private next(ms: number): Promise<Record<string, any>> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }
  async call(args: Record<string, any>): Promise<Record<string, any>> {
    const reply = this.next(10 * MINUTES);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${String(args.call)}: ${JSON.stringify(got).slice(0, 300)} ${this.err.slice(-600)}`);
    if (typeof got.t === 'number') this.t = got.t;
    return got;
  }
  async must(args: Record<string, any>): Promise<Record<string, any>> {
    const reply = await this.call(args);
    expect(reply.ok, `deep-drive ${String(args.call)}: ${JSON.stringify(reply).slice(0, 600)}`).toBe(true);
    return reply;
  }
  async see(): Promise<Snapshot> { return (await this.must({ call: 'see', see: { scope: 'window' } })).snapshot as Snapshot; }
  async wait(ms: number): Promise<void> { await this.must({ call: 'wait_for', wait_for: { t: this.t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 5000 }); }
  async press(keys: string): Promise<void> {
    await this.must({ call: 'act', act: { kind: 'press', keys } });
    await this.wait(200);
  }
  async stop(): Promise<void> {
    if (this.child.stdin?.writable) this.child.stdin.end();
    const deadline = Date.now() + 5000;
    while (!this.exited && Date.now() < deadline) await sleep(20);
    if (!this.exited) this.child.kill('SIGKILL');
  }
}

export function freshHome(): string {
  const home = join(tempDir(), 'home');
  mkdirSync(home, { recursive: true });
  return home;
}

export interface Launch { center: string; theme?: Theme; plant?: string | undefined; home?: string }
export async function launched(o: Launch): Promise<Drive> {
  const drive = await Drive.start({ plant: o.plant, home: o.home ?? freshHome() });
  const center = o.center === CARD ? NEEDS_YOU : o.center;
  await drive.must({ call: 'launch', launch: { from: 'fixture', fixture: RECORD, center, size: [REFERENCE.width, REFERENCE.height], theme: o.theme ?? 'light' } });
  if (o.center === CARD) {
    await drive.must({ call: 'act', locator: { id: CHOICE }, act: { kind: 'click' } });
    await drive.wait(500);
  }
  return drive;
}

export async function shippedPages(): Promise<string[]> {
  const drive = await Drive.start({ home: freshHome() });
  try {
    const reply = await drive.call({ call: 'launch', launch: { from: 'fixture', fixture: RECORD, center: 'deepbuild/no-such-page-1651' } });
    const listed = /one of (\[[^\]]*\])/.exec(String(reply.error?.message ?? ''));
    if (reply.ok || !listed) blocked(`deep-drive's refusal of an unknown center lists no pages: ${JSON.stringify(reply).slice(0, 400)}`);
    return [...JSON.parse(listed![1]!) as string[], CARD];
  } finally {
    await drive.stop();
  }
}

interface Action { name: string; key: string | null }
export function scaleKeys(): { keys: Record<keyof typeof SCALE_ACTIONS, string>; failures: string[] } {
  const table = (JSON.parse(readFileSync(join(REPO, 'crates/deep-app/src/actions.json'), 'utf8')) as { actions: Action[] }).actions;
  const failures: string[] = [];
  const keys = {} as Record<keyof typeof SCALE_ACTIONS, string>;
  for (const [slot, name] of Object.entries(SCALE_ACTIONS) as [keyof typeof SCALE_ACTIONS, string][]) {
    const action = table.find((a) => a.name === name);
    const allowed = ISSUE_KEYS[name]!;
    if (!action) failures.push(`the action table has no action named "${name}"`);
    else if (!action.key || !allowed.includes(action.key)) failures.push(`the action table binds "${name}" to ${JSON.stringify(action.key)}, not ${allowed.join(' or ')}`);
    keys[slot] = action?.key && allowed.includes(action.key) ? action.key : allowed[0]!;
  }
  return { keys, failures };
}

export async function toStep(drive: Drive, biggerPresses: number): Promise<Snapshot> {
  const { keys } = scaleKeys();
  await drive.press(keys.actual);
  for (let i = 0; i < biggerPresses; i++) await drive.press(keys.bigger);
  return drive.see();
}

export function runsOf(s: Snapshot): Run[] | string {
  if (!Array.isArray(s.runs)) return 'the snapshot has no `runs` list';
  return (s.runs as Record<string, unknown>[]).filter((r) => typeof r.text === 'string' && typeof r.size === 'number' && Array.isArray(r.bounds)) as unknown as Run[];
}
export function viewsOf(s: Snapshot): View[] {
  return Array.isArray(s.views) ? (s.views as View[]).filter((v) => typeof v.name === 'string' && Array.isArray(v.bounds)) : [];
}
const inside = (b: number[], [x, y]: [number, number]): boolean => x >= b[0]! && y >= b[1]! && x < b[0]! + b[2]! && y < b[1]! + b[3]!;
const area = (b: number[]): number => b[2]! * b[3]!;
const middle = (b: number[]): [number, number] => [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2];
export const viewAt = (s: Snapshot, at: [number, number], page: string): string =>
  viewsOf(s).filter((v) => inside(v.bounds, at)).sort((a, b) => area(a.bounds) - area(b.bounds))[0]?.name ?? `${page} (in no view)`;
export const said = (text: string): string => JSON.stringify(text.length > 50 ? `${text.slice(0, 49)}…` : text);
export const describeNode = (n: SNode): string => (n.id ? n.id : `${n.role} ${said(n.name ?? '')}`);
const round = (n: number): number => Math.round(n * 1000) / 1000;
export const roleOf = (size: number): string | undefined => Object.entries(ROLES).find(([, pt]) => Math.abs(pt - size) < 0.01)?.[0];

export function paired(before: readonly Run[], after: readonly Run[]): [Run, Run][] {
  const seen = new Map<string, number>();
  const later = new Map<string, Run[]>();
  for (const r of after) later.set(r.text, [...(later.get(r.text) ?? []), r]);
  const pairs: [Run, Run][] = [];
  for (const r of before) {
    const n = seen.get(r.text) ?? 0;
    seen.set(r.text, n + 1);
    const match = later.get(r.text)?.[n];
    if (match) pairs.push([r, match]);
  }
  return pairs;
}

export function scaleOf(base: Snapshot, now: Snapshot): number | string {
  const a = runsOf(base);
  const b = runsOf(now);
  if (typeof a === 'string' || typeof b === 'string') return typeof a === 'string' ? a : (b as string);
  const ratios = paired(a, b).map(([x, y]) => y.size / x.size).sort((p, q) => p - q);
  if (!ratios.length) return 'no string drawn at 100% is drawn again to compare';
  return round(ratios[Math.floor(ratios.length / 2)]!);
}

export const isRow = (n: SNode): boolean => /^(session|ask|project):[^:]+$/.test(n.id ?? '') || ['row', 'list_item', 'table_row', 'tree_item'].includes(n.role);

export function grownFailures(page: string, before: Snapshot, after: Snapshot, factor = BIG): string[] {
  const failures: string[] = [];
  const a = runsOf(before);
  const b = runsOf(after);
  if (typeof a === 'string' || typeof b === 'string') return [`${page}: ${typeof a === 'string' ? a : b}`];
  const pairs = paired(a, b);
  if (!pairs.length) failures.push(`${page}: no string drawn at 100% is drawn at ${factor * 100}%`);
  for (const [x, y] of pairs) {
    const want = round(x.size * factor);
    if (Math.abs(y.size - want) > 0.01) failures.push(`${viewAt(after, middle(y.bounds), page)}: ${said(y.text)} draws at ${y.size} pt, not ${want} pt, ${factor}× its ${roleOf(x.size) ?? `${x.size} pt`} role's ${x.size} pt`);
  }
  const rows = new Map(flat(before.tree).filter((n) => isRow(n) && n.id).map((n) => [n.id!, n]));
  let compared = 0;
  for (const row of flat(after.tree).filter((n) => isRow(n) && n.id && rows.has(n.id))) {
    const was = rows.get(row.id!)!.bounds[3]!;
    if (was <= 0) continue;
    compared += 1;
    const want = was * factor;
    if (Math.abs(row.bounds[3]! - want) > 2) failures.push(`${viewAt(after, middle(row.bounds), page)}: the row ${row.id} is ${row.bounds[3]} px high, not ${want} px, ${factor}× its ${was} px`);
  }
  if (page !== CARD && !compared && rows.size) failures.push(`${page}: none of its ${rows.size} rows is drawn at ${factor * 100}% to compare`);
  return failures;
}

export function atBigFailures(page: string, s: Snapshot): string[] {
  const runs = runsOf(s);
  if (typeof runs === 'string') return [`${page}: ${runs}`];
  const sizes = Object.values(ROLES).map((pt) => round(pt * BIG));
  const off = runs.filter((r) => !sizes.some((pt) => Math.abs(r.size - pt) < 0.01));
  return off.length ? [`${page} isn't at 150%: ${said(off[0]!.text)} draws at ${off[0]!.size} pt, not ${sizes.join(', ')} pt (${off.length} of ${runs.length} strings)`] : [];
}

const crossing = (a: number[], b: number[]): [number, number] => [
  Math.min(a[0]! + a[2]!, b[0]! + b[2]!) - Math.max(a[0]!, b[0]!),
  Math.min(a[1]! + a[3]!, b[1]! + b[3]!) - Math.max(a[1]!, b[1]!),
];
export function overlapFailures(where: string, s: Snapshot): string[] {
  const failures: string[] = [];
  for (const parent of flat(s.tree)) {
    const kids = (parent.children ?? []).filter((c) => c.bounds[2]! > 0 && c.bounds[3]! > 0);
    for (let j = 1; j < kids.length; j++) {
      for (let i = 0; i < j; i++) {
        const [w, h] = crossing(kids[i]!.bounds, kids[j]!.bounds);
        if (w > 2 && h > 2) failures.push(`${where}: ${describeNode(kids[j]!)} overlaps its sibling ${describeNode(kids[i]!)} by ${w}×${h} px`);
      }
    }
  }
  const runs = runsOf(s);
  if (typeof runs === 'string') return [...failures, `${where}: ${runs}`];
  const holders = flat(s.tree).filter((n) => n.role !== 'text_run' && n !== s.tree && n.bounds[2]! > 0 && n.bounds[3]! > 0);
  for (const run of runs) {
    const [x, y, w, h] = run.bounds as [number, number, number, number];
    const parent = holders.filter((n) => inside(n.bounds, [x + 1, y + h / 2])).sort((a, b) => area(a.bounds) - area(b.bounds))[0];
    const box = parent?.bounds ?? [0, 0, s.window.size[0]! * (s.window.scale || 2), s.window.size[1]! * (s.window.scale || 2)];
    const past = Math.max(box[0]! - x, box[1]! - y, x + w - (box[0]! + box[2]!), y + h - (box[1]! + box[3]!));
    if (past > 1) failures.push(`${where}: the text ${said(run.text)} draws ${past} px outside its parent ${parent ? describeNode(parent) : 'the window'}`);
  }
  return failures;
}

export function floorFailures(page: string, base: Snapshot, smallest: Snapshot): string[] {
  const a = runsOf(base);
  const b = runsOf(smallest);
  if (typeof a === 'string' || typeof b === 'string') return [`${page}: ${typeof a === 'string' ? a : b}`];
  const roleBy = new Map(paired(a, b).map(([x, y]) => [y, roleOf(x.size) ?? `${x.size} pt`]));
  return b.filter((r) => r.size < FLOOR - 0.001).map((r) => `${page}: the ${roleBy.get(r) ?? 'unmatched'} role draws ${said(r.text)} at ${round(r.size)} pt, under ${FLOOR} pt`);
}

export async function smallestStep(drive: Drive): Promise<{ base: Snapshot; smallest: Snapshot; steps: number }> {
  const { keys } = scaleKeys();
  const base = await toStep(drive, 0);
  let smallest = base;
  let last: number | string = 1;
  let steps = 0;
  for (; steps < 6; steps++) {
    await drive.press(keys.smaller);
    const now = await drive.see();
    const scale = scaleOf(base, now);
    if (scale === last) break;
    smallest = now;
    last = scale;
  }
  return { base, smallest, steps };
}

export const caught = (failures: readonly string[], ...words: string[]): boolean => failures.some((f) => words.every((w) => f.includes(w)));
