import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
const RATE = 60;
const REASONS = ['not_focused', 'card_presented', 'pointer_unlocked', 'no_action', 'not_applied', 'read_no_change', 'not_read'];

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5873-router-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const onMac = process.platform === 'darwin';

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5873-router-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepDrive(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    if (!onMac) return;
    const dir = mkdtempSync(join(tmpdir(), 'deep-5873-deep-drive-'));
    const args = ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive'];
    const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) { built = { path: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` }; return; }
    copyFileSync(join(TARGET, 'debug', 'deep-drive'), join(dir, 'deep-drive'));
    built = { path: join(dir, 'deep-drive'), error: '' };
  }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-drive builds').toBe('');
    return built.path;
  };
}

export const fixtureRecord = (name: string): string => join(REPO, 'crates', 'deep-replica', 'fixtures', name);

export function reasonName(why: JsonValue | undefined): string {
  if (typeof why === 'string') return why;
  if (!isObject(why)) return '';
  for (const k of ['code', 'reason', 'kind']) if (typeof why[k] === 'string' && REASONS.includes(why[k] as string)) return why[k] as string;
  const keys = Object.keys(why).filter((k) => REASONS.includes(k));
  return keys.length === 1 ? keys[0]! : '';
}

export function reasonFields(why: JsonValue | undefined): JsonObject {
  if (!isObject(why)) return {};
  const inner = why[reasonName(why)];
  return isObject(inner) ? { ...why, ...inner } : why;
}

export function platformerDocument(): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  return {
    format: 1, profile: 'scene', title: 'The ledge', description: 'A character body on a floor that jumps on Space: a #5873 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 5873, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: { jump: { keys: ['Space'] }, open: { keys: ['KeyI'] } },
        contexts: { play: ['jump'], menu: ['open'] },
        look: { buttons: ['primary'] },
      },
    },
    worlds: {
      level: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 5873, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          hero: { kind: 'character', shapes: use('capsule'), pose: { pos: [0, 0.9, 0] }, character: { jump: { height: 1 } } },
        },
        inputs: { jump: { kind: 'jump', targets: ['hero'], on: { control: 'moves', each: 'entry' } } },
      },
    },
    items: { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 1, 0], fov: 45 } } },
  };
}

export interface Node { role: string; name: string; bounds: number[] }

export function nodesOf(tree: JsonValue | undefined, out: Node[] = []): Node[] {
  if (Array.isArray(tree)) { tree.forEach((t) => nodesOf(t, out)); return out; }
  if (!isObject(tree)) return out;
  out.push({ role: String(tree['role'] ?? ''), name: String(tree['name'] ?? ''), bounds: Array.isArray(tree['bounds']) ? tree['bounds'].map(Number) : [] });
  nodesOf(tree['children'], out);
  return out;
}

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: JsonObject) => void)[] = [];
  private exited = false;
  private err = '';

  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: JsonObject;
        try { parsed = JSON.parse(line) as JsonObject; } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }

  static async launch(bin: string, dir: string): Promise<Replica> {
    const out = join(dir, 'out');
    mkdirSync(out, { recursive: true });
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: { ...process.env, HOME: dir, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    const ready = await r.next();
    expect(ready['ready'], `deep-drive starts: ${brief(ready)} ${r.err}`).toBe(true);
    return r;
  }

  private next(): Promise<JsonObject> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => { this.waiting.push(resolve); });
  }

  async must(what: string, args: JsonObject): Promise<JsonObject> {
    const reply = this.next();
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    expect(got['ok'], `${what}: the replica answers ${brief(got, 800)} ${this.err.slice(-600)}`).toBe(true);
    return got;
  }

  async open(address: string): Promise<void> {
    const opened = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    expect(opened['address'], `the window shows ${address}: ${brief(opened, 600)}`).toBe(address);
  }

  async stop(): Promise<void> {
    this.child.stdin!.end();
    if (!this.exited) await new Promise<void>((resolve) => this.child.once('exit', () => resolve()));
  }
}

export function inputRows(tracePath: string): JsonObject[] {
  const rows: JsonObject[] = [];
  const walk = (v: JsonValue | undefined): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) {
      if ('delivered_to' in v && 'dropped' in v && 'serial' in v) rows.push(v);
      else Object.values(v).forEach(walk);
    }
  };
  walk(JSON.parse(readFileSync(tracePath, 'utf8')) as JsonValue);
  return rows;
}
