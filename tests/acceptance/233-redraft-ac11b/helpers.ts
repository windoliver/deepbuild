import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Line = { [key: string]: any };

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC11 = 'AC11 #233.f4f81b7b';
export const TIMEOUT = 7_200_000;
export const WAIT_MINUTES = '60';
export const SIZE: [number, number] = [1920, 1080];
export const FLICKS = 705_600_000;
export const DOC = '01JB233R11B000000000000001';
export const INSTANCES = ['ax', 'curve'];
export const PACKS = ['math', 'verbs'].map((name) => ({ id: `deepbuild/${name}`, dir: join(REPO, 'packs', `${name}-1.0.0`) }));
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const show = (v: unknown): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, 1500));

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|ACCEPTANCE_)/.test(key)) env[key] = value;
  return {
    ...env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
}

export interface Ran { status: number | null; stdout: string; stderr: string; error?: string }
export function run(command: string, args: readonly string[], input?: string): Ran {
  const r = spawnSync(command, [...args], { cwd: REPO, encoding: 'utf8', input, maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv() });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
export const tail = (r: Ran): string => tilde(`${r.error ?? ''}\n${r.stdout.slice(-1500)}\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-2500)}`.trim());

export function builtRelease(pkg: string, bin: string): string {
  const args = ['cargo', 'build', '--locked', '--release', '-p', pkg, '--bin', bin];
  const r = run(join(REPO, 'scripts', 'lease'), args);
  expect(r.status, `${bin} builds: scripts/lease ${args.join(' ')}: ${tail(r)}`).toBe(0);
  return join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'release', bin);
}

const made: string[] = [];
export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-233-ac11b-'));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
export function writeJson(dir: string, name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value)}\n`);
  return path;
}

export function mathDocument(): Line {
  const items: Line = {
    ax: { kind: 'math.axes@1', params: { x_range: [-3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5 } },
    curve: { kind: 'math.plot@1', params: { axes: 'ax', f: 'x^2' } },
    mover: { kind: 'rect@1', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } }, at: { pos: [100, 900, 0] } },
  };
  return {
    format: 1, profile: 'figure', title: 'A parabola on math axes, and a square that moves', description: 'math@1 axes with x squared plotted on them.',
    size: SIZE, transport: { span: '5s' }, packs: ['deepbuild/math@1.0.0'],
    items: Object.fromEntries(Object.entries(items).map(([id, it], k) => [id, { id, name: id, order: `a${k}`, ...it }])),
    channels: { move: { target: 'items/mover/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 100, interp: 'linear' }, k1: { t: '5s', value: 1700 } } } },
  };
}

export const handId = (id: string): string => id.split('.').join('__');
export const fromHandId = (id: string): string => id.split('__').join('.');

export function expansionRows(presented: Line): Line[] {
  const rows = presented['expansions'];
  expect(Array.isArray(rows), `the presented math@1 document reports its expansions: ${show(presented)}`).toBe(true);
  const kinds = (rows as Line[]).map((r) => `${String(r['instance'])} ${String(r['kind'])}`).sort();
  expect(kinds, `each math@1 instance expanded once at check: ${show(rows)}`).toEqual(['ax math.axes@1', 'curve math.plot@1']);
  for (const row of rows as Line[]) expect(Object.keys(row['derived'] ?? {}).length, `${String(row['instance'])} expands into items: ${show(row)}`).toBeGreaterThan(0);
  return rows as Line[];
}

export function writtenByHand(doc: Line, rows: readonly Line[]): Line {
  const items: Line = { ...doc['items'] };
  const channels: Line = { ...doc['channels'] };
  const derivedIds: string[] = [];
  for (const row of rows) {
    const instance = String(row['instance']);
    const derived: Line = row['derived'] ?? {};
    const parented = Object.values(derived).some((d: Line) => d?.['parent'] === instance);
    if (parented) {
      const { params: _params, ...rest } = items[instance];
      items[instance] = { ...rest, kind: 'group@1' };
    } else {
      delete items[instance];
    }
    for (const [id, item] of Object.entries(derived)) {
      items[id] = { ...(item as Line), id };
      derivedIds.push(id);
    }
    Object.assign(channels, row['channels'] ?? {});
  }
  let text = JSON.stringify({ ...doc, title: 'A parabola on axes, written by hand', items, channels });
  for (const id of [...derivedIds].sort((a, b) => b.length - a.length)) text = text.split(`"${id}"`).join(`"${handId(id)}"`);
  const out = JSON.parse(text) as Line;
  delete out['packs'];
  for (const item of Object.values(out['items'] as Line)) delete (item as Line)['layer'];
  return out;
}

export function showScenario(evidence: string, document: Line, calls: readonly Line[]): Line {
  return {
    evidence, sessions: {}, panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } }, packs: PACKS,
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    calls: [{ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] }, ...calls],
  };
}

export function runShow(bin: string, scenario: Line): Line[] {
  const r = run(bin, ['run'], `${JSON.stringify(scenario)}\n`);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `deep-show run answers: ${tail(r)}`).toBe(true);
  const out = JSON.parse(last!) as Line;
  expect(out['ok'], `deep-show run is ok: ${show(out)}`).toBe(true);
  return out['replies'] as Line[];
}

export function presentedClean(reply: Line | undefined, what: string): Line {
  expect(reply?.['outcome'], `${what} is presented: ${show(reply)}`).toBe('presented');
  const errors = (Array.isArray(reply?.['issues']) ? (reply!['issues'] as Line[]) : []).filter((i) => i['severity'] === 'error');
  expect(errors, `${what} raises no error: ${show(errors)}`).toEqual([]);
  return reply!;
}

export const evalAt = (seconds: number): Line => ({ call: 'eval', doc: DOC, t: Math.round(seconds * FLICKS) });

export function ranNodes(reply: Line | undefined, what: string, itemOf: (id: string) => string): string[] {
  expect(reply?.['outcome'], `${what} evaluates: ${show(reply)}`).toBe('evaluated');
  const nodes: Line[] = Array.isArray(reply?.['nodes']) ? reply!['nodes'] : [];
  return nodes.filter((n) => n['run'] === 'ran').map((n) => [n['operator'], n['module'], n['phase'], n['item'] === null || n['item'] === undefined ? '-' : itemOf(String(n['item']))].join(' | '));
}

export function beyond(math: readonly string[], hand: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const key of hand) left.set(key, (left.get(key) ?? 0) + 1);
  const extra: string[] = [];
  for (const key of math) {
    const n = left.get(key) ?? 0;
    if (n > 0) left.set(key, n - 1);
    else extra.push(key);
  }
  return extra;
}

export function recipeOf(node: string, rows: readonly Line[], doc: Line): string {
  const item = node.split(' | ')[3] ?? '-';
  const row = rows.find((r) => r['instance'] === item || Object.keys(r['derived'] ?? {}).includes(item));
  return String(row?.['kind'] ?? doc['items']?.[item]?.['kind'] ?? 'no recipe');
}
