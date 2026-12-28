import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = dirname(fileURLToPath(import.meta.url));
const REPO = join(SUITE, '..', '..', '..');
const RECORD = join(SUITE, 'fixtures', 'record.events.jsonl');
const BIN_DIR = `/tmp/dd1498r5593a-bin-${userInfo().uid}`;
const FLICKS_PER_MS = 705_600;
const BUILD = ['scripts/lease', 'cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];

type Obj = Record<string, unknown>;
type Point = [number, number];

interface Row { session_id: string; event: { kind: string; data?: Record<string, unknown> } }
const ROWS: Row[] = readFileSync(RECORD, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Row);
function recorded(kind: string, field: string, from: (session: string) => boolean): { session: string; text: string } {
  const row = ROWS.find((r) => r.event.kind === kind && from(r.session_id) && typeof r.event.data?.[field] === 'string');
  if (!row) throw Error(`fixtures/record.events.jsonl has no ${kind} with data.${field}`);
  return { session: row.session_id, text: row.event.data?.[field] as string };
}
export const FAILED = recorded('run.finished', 'actual', () => true);
export const OTHER_ROW = recorded('task.created', 'title', (session) => session !== FAILED.session);

let built: Promise<string> | undefined;
export function buildDrive(): Promise<string> {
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

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private stderr = '';
  private t = 0;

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

  static async launch(appPlant?: string): Promise<Replica> {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica renders on macOS only');
    const bin = await buildDrive();
    const dir = mkdtempSync('/tmp/dd1498r5593a-');
    folders.push(dir);
    mkdirSync(join(dir, 'out'));
    mkdirSync(join(dir, 'home'));
    const env: NodeJS.ProcessEnv = { ...withoutDeepSettings(), HOME: join(dir, 'home'), TMPDIR: dir };
    if (appPlant) env.DEEP_HUB_PLANT = appPlant;
    const r = new Replica(spawn(bin, ['--out', join(dir, 'out')], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] }));
    running.push(r);
    const ready = await r.next(300_000);
    if (ready.ready !== true) throw Error(`BLOCKED: deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${r.stderr.slice(-600)}`);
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
      throw Error(`BLOCKED: deep-drive gave no JSON reply while ${what}: ${JSON.stringify(got).slice(0, 300)} ${this.stderr.slice(-600)}`);
    }
    if (typeof got.t === 'number') this.t = got.t;
    if (got.ok !== true) throw Error(`${what}: the replica answered ${JSON.stringify(got.error ?? got).slice(0, 700)}`);
    return got;
  }

  async openSessionPage(session: string): Promise<void> {
    const address = `session/${session}`;
    const r = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    if (r.address !== address) throw Error(`opening ${address} shows ${JSON.stringify(r.address)}`);
  }

  async dragAcrossDrawnString(text: string): Promise<void> {
    await this.must(`waiting for ${JSON.stringify(text)} to draw`, { call: 'wait_for', locator: { text }, wait_for: { state: 'visible' }, timeout: 10_000 });
    const r = await this.must(`probing the drawn string ${JSON.stringify(text)}`, { call: 'probe', locator: { text } });
    const [x, y, w, h] = r.box as [number, number, number, number];
    const mid = Math.round(y + h / 2);
    const from: Point = [x + 1, mid];
    const to: Point = [x + w - 1, mid];
    await this.must(`your drag across ${JSON.stringify(text)} from ${JSON.stringify(from)} to ${JSON.stringify(to)}`, {
      call: 'act',
      act: { kind: 'drag', point: from, to_point: to, source: 'hid' },
    });
  }

  async clipboardAfterYourCopy(marker: string): Promise<string | null> {
    await this.must('putting a marker on the replica\'s own clipboard', { call: 'clipboard', clipboard: { write: marker } });
    await this.must('your ⌘C', { call: 'act', act: { kind: 'press', keys: 'cmd-c', source: 'hid' } });
    let text = await this.clipboard();
    for (let i = 0; i < 20 && text === marker; i++) {
      await this.must('waiting 50 ms of the replica\'s clock', { call: 'wait_for', wait_for: { t: this.t + 50 * FLICKS_PER_MS }, timeout: 5_000 });
      text = await this.clipboard();
    }
    return text;
  }

  private async clipboard(): Promise<string | null> {
    const r = await this.must('reading the replica\'s own clipboard', { call: 'clipboard' });
    return ((r.clipboard as { text?: string | null } | undefined)?.text ?? null);
  }

  async stop(): Promise<void> {
    this.child.stdin!.end();
    const deadline = Date.now() + 5_000;
    while (!this.exited && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    if (!this.exited && this.child.pid) process.kill(this.child.pid, 'SIGKILL');
  }
}
