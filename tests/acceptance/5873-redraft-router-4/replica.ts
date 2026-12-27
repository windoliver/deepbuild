import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = dirname(fileURLToPath(import.meta.url));
const REPO = join(SUITE, '..', '..', '..');
const RECORD = join(SUITE, 'fixtures', 'record.events.jsonl');
const BIN_DIR = `/tmp/dd5873r4-bin-${userInfo().uid}`;
const BUILD = ['scripts/lease', 'cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'];

export const TAG = '#5873.9c63f7e4';
export const SESSION = '01RD5873R40000000000000001';
export const ASK_ADDRESS = 'ask/01RD5873R4AK00000000000001';
export const MAPPED_KEY = { code: 'KeyJ', keystroke: 'j', action: 'jump' } as const;
export const UNMAPPED_KEY = { code: 'KeyQ', keystroke: 'q' } as const;
export const CONTEXT = 'play';
export const IN_VIEW = { item: 'floor' } as const;

type Obj = Record<string, unknown>;

export function platformerPiece(): Obj {
  return {
    format: 1, id: 'jumper', profile: 'scene', title: '#5873 jumper', description: 'The #5873 router redraft\'s piece: one actions control with a jump key and a look.',
    size: [480, 240], seed: 5873, camera: 'cam', transport: { span: '20s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', input: '^1' } }, budget: { class: 'work_product' },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
      floor: { id: 'floor', name: 'floor', order: 'a1', kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
    },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: { [MAPPED_KEY.action]: { keys: [MAPPED_KEY.code] } }, contexts: { [CONTEXT]: [MAPPED_KEY.action] }, look: { buttons: ['primary'] },
      },
    },
  };
}

let built: Promise<string> | undefined;
function buildDrive(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    execFile('sh', BUILD, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(Error(`BLOCKED: sh ${BUILD.join(' ')} failed: ${String(stderr).trim().slice(-2000) || error.message}`));
        return;
      }
      mkdirSync(BIN_DIR, { recursive: true });
      const bin = join(BIN_DIR, 'deep-drive');
      copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), bin);
      resolve(bin);
    });
  });
  return built;
}

const running: Replica[] = [];
const folders: string[] = [];
export async function stopReplicas(): Promise<void> {
  for (const r of running.splice(0)) await r.stop();
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function withoutDeepSettings(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_')));
}

export interface TraceRow { serial?: unknown; kind?: unknown; target?: unknown; delivered_to?: unknown; control?: unknown; action?: unknown; context?: unknown; entry?: unknown; dropped?: unknown; why?: unknown }

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private stderr = '';

  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Obj;
        try {
          parsed = JSON.parse(line) as Obj;
        } catch {
          parsed = { unparsed: line };
        }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });
    child.on('exit', () => {
      this.exited = true;
      for (const wake of this.waiting.splice(0)) wake({ exited: true });
    });
  }

  static async launchWithPieceShown(): Promise<Replica> {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica sends keys and pointers on macOS only; this is not a pass');
    const bin = await buildDrive();
    const dir = mkdtempSync('/tmp/dd5873r4-');
    folders.push(dir);
    mkdirSync(join(dir, 'out'));
    mkdirSync(join(dir, 'home'));
    const env: NodeJS.ProcessEnv = { ...withoutDeepSettings(), HOME: join(dir, 'home'), TMPDIR: dir };
    const r = new Replica(spawn(bin, ['--out', join(dir, 'out')], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] }));
    running.push(r);
    const ready = await r.next(300_000);
    if (ready.ready !== true) throw Error(`BLOCKED: deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${r.stderr.slice(-600)}`);
    await r.must('launching on the fixture record', { call: 'launch', launch: { from: 'fixture', fixture: RECORD } });
    await r.must(`showing the piece as session ${SESSION}'s deep_show`, { call: 'show', show: { session: SESSION, document: platformerPiece() } });
    await r.open(`session/${SESSION}`);
    return r;
  }

  private next(ms: number): Promise<Obj> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });
  }

  private async must(what: string, args: Obj): Promise<Obj> {
    const reply = this.next(300_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) {
      throw Error(`BLOCKED: deep-drive gave no JSON reply while ${what}: ${JSON.stringify(got).slice(0, 300)} ${this.stderr.slice(-600)}`);
    }
    if (got.ok !== true) throw Error(`${what}: the replica answered ${JSON.stringify(got.error ?? got).slice(0, 700)}`);
    return got;
  }

  async open(address: string): Promise<void> {
    const r = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    if (r.address !== address) throw Error(`opening ${address} shows ${JSON.stringify(r.address)}`);
  }

  async pressInPieceView(keystroke: string): Promise<void> {
    await this.must(`pressing ${keystroke} in the piece's view`, { call: 'act', locator: IN_VIEW, act: { kind: 'press', keys: keystroke } });
  }

  async pressWithNoTarget(keystroke: string): Promise<void> {
    await this.must(`pressing ${keystroke}`, { call: 'act', act: { kind: 'press', keys: keystroke } });
  }

  async hoverOverPieceView(): Promise<void> {
    await this.must('hovering over the piece\'s view', { call: 'act', locator: IN_VIEW, act: { kind: 'hover' } });
  }

  async closeAndReadTraceRows(): Promise<TraceRow[]> {
    const closed = await this.must('closing the replica', { call: 'close' });
    const path = (closed.trace as { path?: string } | undefined)?.path;
    if (typeof path !== 'string') throw Error(`close answers no trace path: ${JSON.stringify(closed).slice(0, 500)}`);
    return inputRowsOf(JSON.parse(readFileSync(path, 'utf8')));
  }

  async stop(): Promise<void> {
    if (!this.exited) this.child.stdin!.end();
    const deadline = Date.now() + 5_000;
    while (!this.exited && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    if (!this.exited && this.child.pid) process.kill(this.child.pid, 'SIGKILL');
  }
}

function inputRowsOf(trace: unknown, into: TraceRow[] = []): TraceRow[] {
  if (Array.isArray(trace)) for (const x of trace) inputRowsOf(x, into);
  else if (trace !== null && typeof trace === 'object') {
    if ('dropped' in trace && 'why' in trace) into.push(trace as TraceRow);
    else for (const x of Object.values(trace)) inputRowsOf(x, into);
  }
  return into;
}

export interface Reason { name: string | null; fields: Obj }
export function reasonOf(why: unknown): Reason {
  if (typeof why === 'string') return { name: why, fields: {} };
  if (why === null || typeof why !== 'object' || Array.isArray(why)) return { name: null, fields: {} };
  const o = why as Obj;
  for (const key of ['reason', 'code', 'kind', 'name']) {
    if (typeof o[key] === 'string') {
      const { [key]: name, ...fields } = o;
      return { name: name as string, fields };
    }
  }
  const keys = Object.keys(o);
  if (keys.length === 1) {
    const inner = o[keys[0]!];
    return { name: keys[0]!, fields: inner !== null && typeof inner === 'object' && !Array.isArray(inner) ? inner as Obj : {} };
  }
  return { name: null, fields: o };
}

export const hasNoEntry = (row: TraceRow): boolean => row.entry === null || row.entry === undefined || row.entry === 'none';
export const isKeyRow = (row: TraceRow): boolean => typeof row.kind === 'string' && /key|press/i.test(row.kind);
export const describeRows = (rows: TraceRow[]): string => (rows.length ? rows.map((r) => JSON.stringify(r)).join('\n  ') : 'no input row at all');
