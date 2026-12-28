import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, Replica, driveBin, macOnly, sha256, show, tempDir, type Obj } from '../../184/helpers.ts';
import { PAINTER, SKY, TEMPLATE_TEXT, fallbackPicture, skyTemplate } from '../../1447/logic/helpers.ts';
import { assemble, logicBin, replies, start, type JsonObject, type Program } from '../../533/helpers.ts';
import { encodePng } from '../../1915/fixtures/planted/atlas.mjs';
import type { CheckResult } from '../../../../packages/conformance/src/index.ts';
import type { HttpClient } from '../../../../packages/extension-host/src/source-types.ts';

export { PAINTER, SKY, show, type CheckResult, type JsonObject, type Obj };

export const AC = {
  2: '#1448.283c5c1c',
  3: '#1448.635bcba4',
  5: '#1448.cdd09c86',
} as const;

export const TIMEOUT = 5_400_000;
const DEADLINE = 3_600_000;
export const RUNS = 3;
export const SEED = 1448;
export const SPAN = { steps: 120 } as const;
const WON = `${PAINTER}.won >= 1`;
export const GOAL = 'painted';
export const PROMPT = TEMPLATE_TEXT.replace('{weather}', 'stormy').replace('{hour}', '18');

const READS_AT = 0;
const WRITES_AT = 4096;
const SERVICES_AT = 8192;
const READING_STATE_AT = READS_AT + 12;

type Win = 'ready' | 'settled';
export function painterProgram(win: Win): Program {
  const won = `(i32.store (i32.const ${WRITES_AT}) (i32.const 1))`;
  const onArrival = win === 'ready' ? `(if (i32.eqz (i32.load (i32.const ${READING_STATE_AT}))) (then ${won}))` : won;
  return assemble(`painter_${win}`, `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "services_at") i32 (i32.const ${SERVICES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (if (i32.gt_u (i32.load (i32.const ${READS_AT})) (i32.const 0))
      (then ${onArrival}))
    (if (i64.eqz (local.get $k))
      (then
        (i32.store (i32.const ${SERVICES_AT}) (i32.const 1))
        (i32.store (i32.const ${SERVICES_AT + 8}) (i32.const 0))
        (i32.store (i32.const ${SERVICES_AT + 12}) (i32.const 0))
        (f64.store (i32.const ${SERVICES_AT + 16}) (f64.const 1))
        (f64.store (i32.const ${SERVICES_AT + 24}) (f64.const 18)))
      (else (i32.store (i32.const ${SERVICES_AT}) (i32.const 0))))))`);
}

const FALLBACK = fallbackPicture();
export const FALLBACK_SHA = sha256(FALLBACK);

export function livePiece(program: Program, template: Obj, o: { controls?: Obj } = {}): Obj {
  return {
    seed: SEED,
    class: 'figure',
    controls: { tap: { kind: 'slider' }, ...(o.controls ?? {}) },
    sources: { [SKY]: { shape: 'asset' } },
    items: {
      [PAINTER]: {
        kind: 'logic@1',
        params: {
          program: program.sha,
          step_rate: 60,
          reads: [`reading:${SKY}`],
          writes: { won: { type: 'i32' } },
          services: { 'gen.ask@1': { max_per_step: 1 } },
          live: { [SKY]: template },
        },
      },
    },
    assets: { [program.sha]: program.b64, [FALLBACK_SHA]: FALLBACK.toString('base64') },
  };
}
export const skyPiece = (win: Win): Obj => livePiece(painterProgram(win), skyTemplate(FALLBACK_SHA) as unknown as Obj);

export function onDeepLogic(calls: JsonObject[], planted?: string): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  return replies(start(logicBin(), args, calls), calls, `deep-logic ${args.join(' ')}`.trim());
}

export function recordedPicture(): { png: Buffer; sha: string } {
  const data = new Uint8Array(256 * 128 * 4);
  for (let i = 0; i < 256 * 128; i++) data.set([230, 120, 30 + (i % 7), 255], i * 4);
  const png = encodePng({ width: 256, height: 128, data });
  return { png, sha: sha256(png) };
}

const ulid = (n: number): string => `01JD1448P${String(n).padStart(17, '0')}`;
export const DOC = { needs: ulid(1), fixed: ulid(2) } as const;
const PIECES = new Map<string, Obj>();
export function putPiece(doc: string, piece: Obj): string {
  PIECES.set(`${doc}@1`, piece);
  return `${doc}@1`;
}

export interface Played { piece: string | null; call: Obj; reply: Obj }
export class Pool {
  readonly log: Played[] = [];
  readonly evidence = tempDir('evidence');
  private readonly free: number[];
  private readonly queue: ((i: number) => void)[] = [];
  private constructor(readonly replicas: Replica[]) { this.free = replicas.map((_, i) => i); }
  static async open(n: number, plant?: string): Promise<Pool> {
    macOnly();
    const bin = driveBin('debug');
    return new Pool(await Promise.all(Array.from({ length: n }, () => Replica.start(bin, plant))));
  }
  keep(png: Buffer): string {
    const sha = sha256(png);
    mkdirSync(join(this.evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(this.evidence, sha.slice(0, 2), sha.slice(2)), png);
    return sha;
  }
  private take(): Promise<number> {
    const i = this.free.shift();
    return i !== undefined ? Promise.resolve(i) : new Promise((done) => this.queue.push(done));
  }
  private give(i: number): void {
    const next = this.queue.shift();
    if (next) next(i);
    else this.free.push(i);
  }
  async play(run: Obj, piece: string | null = null): Promise<Obj> {
    const i = await this.take();
    try {
      const reply = await this.replicas[i]!.call({ call: 'play', ...run, evidence: this.evidence });
      const { piece: _body, ...call } = run;
      this.log.push({ piece, call, reply });
      return reply;
    } finally {
      this.give(i);
    }
  }
  readonly hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const body = PIECES.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    return this.play({ ...run, piece: body }, String(piece));
  };
  botPlays(piece: string): Played[] {
    return this.log.filter((p) => p.piece === piece && p.call['bot'] !== undefined && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
  }
}

export const liveRows = (p: Played): Obj[] => (Array.isArray(p.reply['live']) ? (p.reply['live'] as Obj[]) : []);

export interface Hub { host: Obj; httpCalls: string[] }
const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
export async function openHub(pool: Pool): Promise<Hub> {
  const hostEntry = await import('../../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub1448');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  expect(existsSync(join(PLAYTEST_DIR, 'deepbuild.json')), 'the playtest extension is at packages/checks/playtest').toBe(true);
  const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const httpCalls: string[] = [];
  const http: HttpClient = async (request) => { httpCalls.push(`${request.method} ${request.url}`); throw Error('this suite makes no live call'); };
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, now: Date.now, replica: pool.hub, http,
    release: [{ id: 'deepbuild/playtest', version: String(m['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }],
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: Object.values(DOC) } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `deepbuild/playtest passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `deepbuild/playtest loads in the hub: ${show(load)}`).toBe('hub');
  return { host, httpCalls };
}

const POLICY: Obj = { policy: { pick: { tap: { from: [0, 1], every: 0.5 } } } };
export const playInput = (piece: string, o: Obj = {}): Obj => ({
  piece, bots: [POLICY], runs: RUNS, seed: SEED, span: SPAN, goals: [{ name: GOAL, when: WON }], frames: { every: 0 }, ...o,
});
export async function runCheck(hub: Hub, kind: string, play: Obj): Promise<CheckResult> {
  const spec = { kind, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play };
  return (await hub.host['runCheck'](kind, spec, { checkout: tempDir('checkout1448'), deadline: DEADLINE })) as CheckResult;
}
export const shown = (r: CheckResult): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;

export interface Endpoint { url: string; calls: string[] }
export async function openEndpoint(): Promise<Endpoint> {
  const calls: string[] = [];
  const { png } = recordedPicture();
  const server = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    req.resume();
    res.writeHead(200, { 'content-type': 'image/png' }).end(png);
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  closers.push(() => new Promise<void>((closed) => server.close(() => closed())));
  const at = server.address();
  const port = typeof at === 'object' && at ? at.port : 0;
  return { url: `http://127.0.0.1:${port}/v1/images/generations`, calls };
}
