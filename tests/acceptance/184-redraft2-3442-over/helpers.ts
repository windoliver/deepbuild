import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';

export type Obj = Record<string, unknown>;

export const TAG = '#184.430caa9a';
export const REPO = join(import.meta.dirname, '..', '..', '..');
export const FLICKS = 705_600_000;
export const FUEL_CAP = 10_000_000;
export const FIGURE_FRAME_CPU_NS = 4_000_000;
export const REFERENCE_APP_NS_PER_FUEL = 0.25;

export function designStepCeiling(hz: number): number {
  return Math.min(FUEL_CAP, Math.floor((FIGURE_FRAME_CPU_NS * 3) / 4 / Math.ceil(hz / 60) / REFERENCE_APP_NS_PER_FUEL));
}

export function onMac(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: the replica's deep-drive plays on macOS only; this is ${process.platform}; this is not a pass`);
}

const scratch = mkdtempSync(join(tmpdir(), 'da184-over-'));
const children: ChildProcessWithoutNullStreams[] = [];
afterAll(() => {
  for (const child of children.splice(0)) {
    child.stdin.end();
    if (child.pid !== undefined && child.exitCode === null) {
      try { process.kill(child.pid, 'SIGTERM'); } catch { void 0; }
    }
  }
  rmSync(scratch, { recursive: true, force: true });
});

let built: Promise<string> | undefined;
export function driveBin(): Promise<string> {
  built ??= new Promise<string>((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    execFile('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'], { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _out, stderr) => {
      if (error) return reject(Error(`BLOCKED: cargo build -p deep-replica --bin deep-drive failed: ${String(stderr).slice(-1500) || error.message}`));
      const target = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive');
      const copy = join(scratch, 'deep-drive');
      copyFileSync(target, copy);
      resolve(copy);
    });
  });
  return built;
}

const fixture = (name: string): Buffer => readFileSync(join(REPO, 'packages', 'checks', 'playtest', 'fixtures', `${name}.wasm`));
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

const ROUTE_BOT_WASM = fixture('route-bot');
export const ROUTE_BOT = { logic: { program: sha256(ROUTE_BOT_WASM), reads: ['maze.pos'], plays: { press: 'arrow' } } };
export const ARROW_POLICY = { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } };

function mazePiece(program: Buffer, hz: number, budget?: number): { piece: Obj; assets: Obj } {
  const params: Obj = {
    program: sha256(program),
    step_rate: hz,
    reads: ['arrow'],
    ...(budget === undefined ? {} : { budget: { fuel: budget } }),
    writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' }, presses: { type: 'i32' } },
  };
  return {
    piece: { seed: 184, class: 'figure', controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } }, items: { maze: { kind: 'logic@1', params } } },
    assets: { [sha256(program)]: program.toString('base64'), [sha256(ROUTE_BOT_WASM)]: ROUTE_BOT_WASM.toString('base64') },
  };
}

export const PIECES: Record<string, { piece: Obj; assets: Obj }> = {
  'maze@1': mazePiece(fixture('maze'), 60),
  'busy-240@1': mazePiece(fixture('maze-busy'), 240, FUEL_CAP),
};

export class Replica {
  private chain: Promise<unknown>;
  private exited: Error | null = null;
  private readonly waiting: { done(v: Obj): void; fail(e: Error): void }[] = [];

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    let buffer = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        if (line.trim()) this.waiting.shift()?.done(JSON.parse(line) as Obj);
      }
    });
    child.on('exit', (code, signal) => {
      this.exited = Error(`deep-drive exited ${String(signal ?? code)} before replying`);
      for (const w of this.waiting.splice(0)) w.fail(this.exited);
    });
    this.chain = this.reply().then((ready) => {
      if (ready['ready'] !== true) throw Error(`deep-drive didn't start: ${JSON.stringify(ready)}`);
    });
  }

  static async start(name: string): Promise<Replica> {
    const bin = await driveBin();
    const out = join(scratch, name);
    mkdirSync(out, { recursive: true });
    const child = spawn(bin, ['--out', out], { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stderr.resume();
    children.push(child);
    return new Replica(child);
  }

  private reply(send?: string): Promise<Obj> {
    return new Promise<Obj>((done, fail) => {
      if (this.exited) return fail(this.exited);
      this.waiting.push({ done, fail });
      if (send) this.child.stdin.write(send);
    });
  }

  call(line: Obj): Promise<Obj> {
    const next = this.chain.then(() => this.reply(`${JSON.stringify(line)}\n`));
    this.chain = next.catch(() => undefined);
    return next;
  }

  async play(piece: string, run: Obj): Promise<Obj> {
    const body = PIECES[piece];
    if (!body) throw Error(`no piece ${piece} in this suite`);
    const reply = await this.call({ call: 'play', ...body, ...run });
    if (reply['ok'] !== true) throw Error(JSON.stringify(reply['error'] ?? reply));
    return reply;
  }
}

export interface Failure { test: string; message: string; assertion: boolean }
export interface RunShown { test: string; seed: number; outcome: Obj }
export interface PlaytestResult { outcome: string; testsRun: number; failures: Failure[]; runs?: RunShown[] }

export async function runPlaytest(replica: Replica, play: Obj): Promise<PlaytestResult> {
  const entry = (await import(join(REPO, 'packages', 'checks', 'playtest', 'index.ts'))) as { default: (deep: Obj) => void };
  const runners = new Map<string, (spec: Obj) => Promise<PlaytestResult>>();
  entry.default({
    registerCheck: (kind: string, runner: (spec: Obj) => Promise<PlaytestResult>) => { runners.set(kind, runner); },
    canvas: { play: (piece: string, run: Obj) => replica.play(piece, run) },
    source: { ask: async () => ({ status: null, body: '' }) },
  });
  const runner = runners.get('playtest');
  expect(runner, 'the playtest plug-in registers the check kind playtest through deep.registerCheck').toBeTypeOf('function');
  return runner!({ play });
}

export const fuelOf = (answer: Obj, item: string): number[] => ((answer['fuel'] as Obj | undefined)?.[item] as number[] | undefined) ?? [];
export const startOf = (answer: Obj): number => ((answer['checkpoints'] as { step: number }[] | undefined)?.[0]?.step ?? 0);
export const show = (v: unknown): string => JSON.stringify(v, null, 0).slice(0, 2000);
