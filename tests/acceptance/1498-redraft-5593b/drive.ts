import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';

const SUITE = dirname(fileURLToPath(import.meta.url));
const REPO = join(SUITE, '..', '..', '..');
const RECORD = join(SUITE, 'fixtures', 'record.events.jsonl');
const FLICKS_A_SECOND = 705_600_000;
const BIN_DIR = `/tmp/dd1498r5593b-bin-${userInfo().uid}`;

export const TAG = '#1498.0cea7471';

type Obj = Record<string, any>;
export type Point = [number, number];

interface Row { session_id: string; event: Obj }
const ROWS: Row[] = readFileSync(RECORD, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Row);

function recordField(kind: string, field: string, where: (row: Row) => boolean = () => true): Row & { value: string } {
  const row = ROWS.find((r) => r.event.kind === kind && where(r) && typeof r.event.data?.[field] === 'string');
  if (!row) throw Error(`fixtures/record.events.jsonl has no ${kind} with a data.${field}`);
  return { ...row, value: row.event.data[field] as string };
}

const failedRun = recordField('run.finished', 'actual', (r) => r.event.data?.outcome === 'failed');
export const FAILED_SESSION = failedRun.session_id;
export const FAILURE_LINE = failedRun.value.split('\n')[0]!;
export const OTHER_ROW_TITLE = recordField('task.created', 'title', (r) => r.session_id !== FAILED_SESSION).value;

let built: Promise<string> | undefined;
function driveBinary(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const args = [join(REPO, 'scripts', 'lease'), 'cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
    execFile('sh', args, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(Error(`BLOCKED: sh ${args.join(' ')} failed: ${String(stderr).trim().slice(-2000) || error.message}`));
        return;
      }
      try {
        mkdirSync(BIN_DIR, { recursive: true });
        const copied = join(BIN_DIR, `deep-drive.${process.pid}`);
        copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), copied);
        renameSync(copied, join(BIN_DIR, 'deep-drive'));
        resolve(join(BIN_DIR, 'deep-drive'));
      } catch (e) {
        reject(e as Error);
      }
    });
  });
  return built;
}

const started: Replica[] = [];
const folders: string[] = [];
export function useDrive(): void {
  beforeAll(async () => {
    await driveBinary();
  }, 3_600_000);
  afterAll(async () => {
    for (const r of started.splice(0)) await r.stop();
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
  }, 60_000);
}

function withoutDeepSettings(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_')) env[key] = value;
  return env;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private err = '';
  private t = 0;

  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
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
    child.stderr!.setEncoding('utf8').on('data', (d: string) => {
      this.err = (this.err + d).slice(-4000);
    });
    child.on('exit', () => {
      this.exited = true;
      for (const wake of this.waiting.splice(0)) wake({ exited: true });
    });
  }

  static async launch(): Promise<Replica> {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica renders on macOS only; this test never passes elsewhere');
    const bin = await driveBinary();
    const dir = mkdtempSync('/tmp/dd1498r5593b-');
    folders.push(dir);
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out);
    mkdirSync(home);
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: { ...withoutDeepSettings(), HOME: home, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    started.push(r);
    const ready = await r.next(300_000);
    if (ready.ready !== true) throw Error(`BLOCKED: deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${r.err.slice(-600)}`);
    await r.must('launching on the fixture record', { call: 'launch', launch: { from: 'fixture', fixture: RECORD } });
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
      throw Error(`BLOCKED: deep-drive gave no JSON reply to ${String(args.call)}: ${JSON.stringify(got).slice(0, 300)} ${this.err.slice(-600)}`);
    }
    if (typeof got.t === 'number') this.t = got.t;
    if (got.ok !== true) throw Error(`${what}: the replica answered ${JSON.stringify(got.error ?? got).slice(0, 700)} to ${JSON.stringify(args).slice(0, 300)}`);
    return got;
  }

  async openSession(session: string): Promise<void> {
    const address = `session/${session}`;
    const r = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    if (r.address !== address) throw Error(`opening ${address} shows ${JSON.stringify(r.address)}${r.said ? `: ${String(r.said)}` : ''}`);
  }

  async dragAcrossDrawnString(text: string): Promise<void> {
    const r = await this.must(`finding the drawn string ${JSON.stringify(text)}`, { call: 'probe', locator: { text } });
    const box: unknown = r.box;
    if (!Array.isArray(box) || box.length !== 4 || !box.every((n) => typeof n === 'number')) throw Error(`probe gives no [x, y, w, h] box for ${JSON.stringify(text)}: ${JSON.stringify(r).slice(0, 300)}`);
    const [x, y, w, h] = box as number[];
    const middle = Math.round(y! + h! / 2);
    const from: Point = [x! + 1, middle];
    const to: Point = [x! + w! - 1, middle];
    await this.must(`your drag across ${JSON.stringify(text)} from ${JSON.stringify(from)} to ${JSON.stringify(to)}`, { call: 'act', act: { kind: 'drag', point: from, to_point: to, source: 'hid' } });
  }

  async putOnClipboard(text: string): Promise<void> {
    const r = await this.must('putting text on the replica\'s own clipboard', { call: 'clipboard', clipboard: { write: text } });
    if (r.clipboard?.text !== text) throw Error(`the clipboard call wrote ${JSON.stringify(text)} but answers ${JSON.stringify(r.clipboard)}`);
  }

  private async clipboardText(): Promise<string | null> {
    const r = await this.must('reading the replica\'s own clipboard', { call: 'clipboard' });
    const text: unknown = r.clipboard?.text;
    if (text !== null && typeof text !== 'string') throw Error(`the clipboard call answers no clipboard.text: ${JSON.stringify(r).slice(0, 300)}`);
    return text;
  }

  async copyAfterHolding(held: string): Promise<string | null> {
    await this.must('your ⌘C', { call: 'act', act: { kind: 'press', keys: 'cmd-c', source: 'hid' } });
    let text = await this.clipboardText();
    for (let i = 0; i < 20 && text === held; i++) {
      await this.must('waiting 50 ms of the replica\'s clock', { call: 'wait_for', wait_for: { t: this.t + Math.round((50 * FLICKS_A_SECOND) / 1000) }, timeout: 5_050 });
      text = await this.clipboardText();
    }
    return text;
  }

  async stop(): Promise<void> {
    if (!this.exited) this.child.stdin!.end();
    const deadline = Date.now() + 5_000;
    while (!this.exited && Date.now() < deadline) await pause(20);
    if (!this.exited) this.child.kill('SIGKILL');
  }
}
