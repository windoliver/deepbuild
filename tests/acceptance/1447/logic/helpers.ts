import { execFileSync, spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll } from 'vitest';
import { encodePng } from '../../1915/fixtures/planted/atlas.mjs';
import { REPO, replies, sha256, show, start, type JsonObject, type JsonValue, type Program } from '../../533/helpers.ts';

export { REPO, sha256, show, type JsonObject, type JsonValue, type Program };

export const AC = {
  6: '#1447.f4c2b0fa',
  7: '#1447.a23d774d',
  9: '#1447.ed4c980c',
} as const;

export const TIMEOUT = 5_400_000;
export const TEMPLATE_TEXT = 'A {weather} sky over the harbour at {hour} o\'clock, painted in flat colours';
export const SKY = 'sky';
export const PAINTER = 'painter';
export const SHOWN = 'shown';

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const GIT_VARIABLES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_PREFIX'];

export const redact = (text: string): string => text.replaceAll(homedir(), '~').replaceAll(tmpdir(), '<tmp>');
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${redact(why)}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${redact(why)}; this is not a pass`); };

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of GIT_VARIABLES) delete env[name];
  return {
    ...env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    ...extra,
  };
}

const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', env: cleanEnv(), maxBuffer: 64 * 1024 * 1024 }).trim();

let copies = '';
afterAll(() => { if (copies) rmSync(copies, { recursive: true, force: true }); copies = ''; });
function copyOut(bin: string, name: string): string {
  if (!copies) copies = mkdtempSync(join(tmpdir(), 'deep-1447-logic-'));
  const to = join(copies, name);
  copyFileSync(bin, to);
  return to;
}

function releaseBuild(cwd: string, target: string, what: string): string {
  const r = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-logic'], {
    cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }),
  });
  if (r.error) blocked(`cargo could not run for ${what}: ${r.error.message}`);
  if (r.status !== 0) blocked(`cargo build --locked --release --bin deep-logic failed for ${what}: ${(r.stderr ?? '').slice(-3000)}`);
  return join(target, 'release', 'deep-logic');
}

let change = '';
export function changeLogic(): string {
  if (!change) change = copyOut(releaseBuild(REPO, TARGET, 'this checkout'), 'deep-logic-change');
  return change;
}

export function referenceCommit(): string {
  const base = git('merge-base', 'HEAD', 'origin/main');
  return base === git('rev-parse', 'HEAD') ? git('rev-parse', 'HEAD^1') : base;
}

let base: { sha: string; bin: string } | undefined;
export function baseLogic(): { sha: string; bin: string } {
  if (base) return base;
  let sha = '';
  try { sha = referenceCommit(); } catch (e) { blocked(`git merge-base HEAD origin/main: ${(e as Error).message}`); }
  const dir = join(TARGET, 'acceptance-1447-logic', `base-${sha.slice(0, 12)}`);
  const tree = join(dir, 'tree');
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = join(dir, 'tree.tar');
    git('archive', '--format=tar', '-o', tar, sha);
    execFileSync('tar', ['-xf', tar, '-C', tree]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  base = { sha, bin: copyOut(releaseBuild(tree, join(dir, 'target'), `the merge base ${sha.slice(0, 12)}`), 'deep-logic-base') };
  return base;
}

export function onLogic(bin: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  return replies(start(bin, args, calls), calls, `deep-logic ${args.join(' ')}`.trim());
}

export class LogicProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly lines: string[] = [];
  private buffer = '';
  private waiting: ((line: string | null) => void) | null = null;
  private stderr = '';
  private ended: Promise<void>;
  constructor(bin: string) {
    this.child = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let at = this.buffer.indexOf('\n'); at >= 0; at = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);
        const wake = this.waiting;
        this.waiting = null;
        if (wake) wake(line); else this.lines.push(line);
      }
    });
    this.child.stderr.setEncoding('utf8').on('data', (d: string) => { this.stderr += d; });
    this.ended = new Promise((done) => this.child.on('close', () => { this.waiting?.(null); this.waiting = null; done(); }));
  }
  async call(line: JsonObject): Promise<{ reply: JsonObject; ns: number }> {
    const answered = new Promise<string | null>((wake) => {
      const ready = this.lines.shift();
      if (ready !== undefined) wake(ready); else this.waiting = wake;
    });
    const from = process.hrtime.bigint();
    this.child.stdin.write(`${JSON.stringify(line)}\n`);
    const text = await answered;
    const ns = Number(process.hrtime.bigint() - from);
    if (text === null) throw Error(`deep-logic ended before answering ${show(line).slice(0, 200)}: ${redact(this.stderr.slice(-1500))}`);
    return { reply: JSON.parse(text) as JsonObject, ns };
  }
  async close(): Promise<void> {
    this.child.stdin.end();
    await this.ended;
  }
}

export function fallbackPicture(): Buffer {
  const data = new Uint8Array(16 * 8 * 4);
  for (let i = 0; i < 16 * 8; i++) data.set([40, 90, 160, 255], i * 4);
  return encodePng({ width: 16, height: 8, data });
}

export interface LiveTemplate { template: string; slots: Record<string, JsonValue>; size: [number, number]; per_minute: number; fallback: string }
export const skyTemplate = (fallback: string): LiveTemplate => ({
  template: TEMPLATE_TEXT,
  slots: { weather: ['clear', 'stormy', 'foggy'], hour: { min: 0, max: 23 } },
  size: [256, 128],
  per_minute: 6,
  fallback,
});

export interface PieceOptions { players?: number; images?: boolean }
export function livePiece(program: Program, o: PieceOptions = {}): JsonObject {
  const picture = fallbackPicture();
  const fallback = sha256(picture);
  return {
    seed: 1447,
    ...(o.players === undefined ? {} : { players: o.players }),
    sources: { [SKY]: { shape: 'asset' } },
    items: {
      [PAINTER]: {
        kind: 'logic@1',
        params: {
          program: program.sha,
          step_rate: 60,
          reads: [`reading:${SKY}`],
          writes: { [SHOWN]: { type: 'i32' } },
          services: { 'gen.ask@1': { max_per_step: 1 } },
          live: { [SKY]: skyTemplate(fallback) as unknown as JsonObject },
        },
      },
    },
    ...(o.images ? { images: { backdrop: { live: SKY, request: `${PAINTER}.${SHOWN}` } } } : {}),
    assets: { [program.sha]: program.b64, [fallback]: picture.toString('base64') },
  };
}

export const checkCall = (piece: JsonObject): JsonObject => ({ call: 'check', piece });
export const openCall = (piece: JsonObject): JsonObject => ({ call: 'open', piece, track: [] });
export const stepCall = (session: string, to: number): JsonObject => ({ call: 'step', session, to });
