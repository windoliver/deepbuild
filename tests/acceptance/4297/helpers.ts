import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, expect } from 'vitest';
import type { HttpRequest } from '../../../packages/extension-host/src/source-types.ts';
import { PLAYTEST_DIR, PLAYTEST_ID, Pool, driveBin, show, tempDir, type CheckResult, type Obj } from '../184/helpers.ts';
import { emptySecrets } from '../1048/helpers.ts';
import { GOAL, GRID_PLAY, PATH, SPAN, STEPS_EACH, WAY_OUT, mazeDocument } from './maze.ts';
import { answer, said } from './stand-in.ts';

export { macOnly, sha256, show, type Obj } from '../184/helpers.ts';

export const AC = { 1: '#4297.a4e46ddc', 2: '#4297.d5df89d4', 3: '#4297.465218ec', 4: '#4297.46430804', 5: '#4297.e8f125c8' } as const;
export const TIMEOUT = 5_400_000;
export const DROPS_FIRST_ENTRY = 'drops-first-bot-entry';
const DEADLINE = 3_600_000;
const PROVIDER_HOST = 'maze-reader.test';

export const DOC = { clean: '01JB4297P00000000000000001', twin: '01JB4297P00000000000000002', blind: '01JB4297P00000000000000003' } as const;
const documents = (): Record<string, Obj> => ({
  [DOC.clean]: mazeDocument(DOC.clean),
  [DOC.twin]: mazeDocument(DOC.twin, { exit: 'floor' }),
  [DOC.blind]: mazeDocument(DOC.blind, { camera: false }),
});

export const valuesBot = (budget?: Obj): Obj => ({ model: { provider: `${PROVIDER_HOST}@1`, ...(budget ? { budget } : {}) } });
export const frameBot = (budget?: Obj): Obj => ({ model: { ...valuesBot(budget)['model'], sees: 'frame' } });
export const walkingBot: Obj = {
  policy: { keys: Object.fromEntries([...new Set(WAY_OUT)].map((control) => [control, WAY_OUT.flatMap((c, i) => (c === control ? [[(i + 1) / 10, 1]] : []))])) },
};
export const playtest = (bots: Obj[], more: Obj = {}): Obj => ({
  piece: `${DOC.clean}@1`, play: GRID_PLAY, bots, runs: 1, seed: 4297, span: SPAN, goals: [GOAL], piece_seed: 'own', ...more,
});

export type Result = CheckResult & { runs: Obj[]; [field: string]: unknown };
export interface Checked { result: Result; requests: HttpRequest[]; stepped: number }
export interface Hub { check: (input: Obj) => Promise<Checked>; refused: string[]; pool: Pool; evidence: string }

const closers: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

export async function openHub(plant?: string): Promise<Hub> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const { openEvidenceStore } = await import('../../../packages/evidence/src/index.ts');
  const dir = tempDir('hub4297');
  const [home, evidence] = [join(dir, 'deepbuild'), join(dir, 'evidence')];
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const { version } = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as { version: string };
  const replica = { bin: driveBin('debug'), ...(plant ? { plant } : {}) };
  const pool = await Pool.open([replica, replica]);
  const held = documents();
  const [requests, refused]: [HttpRequest[], string[]] = [[], []];

  const keepFrames = (reply: Obj): void => {
    for (const sha of hashesIn(reply)) {
      const [frame, kept] = [pool.frameFile(sha), evidenceFile(evidence, sha)];
      if (!frame || existsSync(kept)) continue;
      mkdirSync(dirname(kept), { recursive: true });
      writeFileSync(kept, readFileSync(frame));
    }
  };
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor, trust, home, now: Date.now, secrets: emptySecrets(), evidence: await openEvidenceStore({ root: evidence }),
    release: [{ id: PLAYTEST_ID, version, digest: hostEntry.packageDigest(PLAYTEST_DIR) }],
    replica: async ({ call: _call, piece, lease: _lease, ...run }: Obj) => {
      const reply = await pool.play({ ...run, document: held[String(piece).split('@')[0]!], evidence }, String(piece));
      keepFrames(reply);
      return reply;
    },
    http: async (request: HttpRequest) => {
      if (new URL(request.url).host !== PROVIDER_HOST) {
        refused.push(`${request.method} ${request.url}`);
        throw Error('this suite makes no live call');
      }
      requests.push(request);
      return { status: 200, headers: { 'content-type': 'text/plain' }, body: answer(request) };
    },
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(() => host['close'](), () => supervisor.close(), () => record.close());
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: Object.values(DOC), hosts: [{ host: PROVIDER_HOST, quota: { calls: 100_000, per_ms: 60_000 } }] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `the playtest passes its conformance on this suite's hub: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status, `the playtest loads on this suite's hub: ${show(load)}`).toBe('loaded');

  const check = async (play: Obj): Promise<Checked> => {
    const [asked, plays] = [requests.length, pool.log.length];
    const spec = { kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play };
    const result = await host['runCheck']('playtest', spec, { checkout: tempDir('checkout4297'), deadline: DEADLINE }) as Result;
    return { result, requests: requests.slice(asked), stepped: pool.log.slice(plays).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0).length };
  };
  return { check, refused, pool, evidence };
}

const evidenceFile = (root: string, sha: string): string => join(root, sha.slice(0, 2), sha.slice(2));
const hashesIn = (value: Obj): string[] => [...new Set(JSON.stringify(value).match(/\b[0-9a-f]{64}\b/g))];
export const textsNamed = (hub: Hub, result: Result): { sha: string; text: string }[] => hashesIn(result)
  .filter((sha) => existsSync(evidenceFile(hub.evidence, sha)))
  .map((sha) => ({ sha, bytes: readFileSync(evidenceFile(hub.evidence, sha)) }))
  .flatMap(({ sha, bytes }) => (said(bytes).pictures.length ? [] : [{ sha, text: bytes.toString('utf8') }]));
export const isKept = (hub: Hub, sha: string): boolean => existsSync(evidenceFile(hub.evidence, sha)) || hub.pool.frameFile(sha) !== null;

export const told = (r: Result): string => `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 2500) || '(none)'}`;
export const failing = (r: Result, code: string): string[] => r.failures.filter((f) => f.message.startsWith(code)).map((f) => f.message);
export const wayOutStep = (run: Obj): number | undefined => run['goals']?.[GOAL.name]?.step as number | undefined;

export function pictureIn(request: HttpRequest, what: string): Buffer {
  const { pictures } = said(request);
  expect(pictures.length, `${what} holds a picture: ${show(request, 600)}`).toBeGreaterThan(0);
  return pictures[0]!;
}

export interface Again { first: Obj; replay: Obj }
export async function playedAgain(hub: Hub, input: Obj, run: Obj): Promise<Again> {
  const first = hub.pool.log.find((p) => p.call['bot'] && p.reply['track'] === run['track'] && p.reply['steps'] === SPAN.steps)?.reply;
  expect(first, `a replica recorded the track of ${String(run['test'])}`).toBeDefined();
  const replay = await hub.pool.play({
    document: documents()[String(input['piece']).split('@')[0]!], evidence: hub.evidence, seed: run['seed'], piece_seed: input['piece_seed'], span: SPAN,
    track: first!['entries'], play: GRID_PLAY, values: Object.values(PATH), frames: [],
  });
  expect(replay['ok'], `the track of ${String(run['test'])} plays again without its bot: ${show(replay)}`).toBe(true);
  return { first: first!, replay };
}

export type Row = [number, number, number];
export function rowsAsked(replay: Obj): Row[][] {
  const [legal, count] = [replay['values'][PATH.legal], replay['values'][PATH.nlegal]] as [number[][], number[][]];
  const steps = Array.from({ length: Math.ceil((SPAN.steps - 1) / STEPS_EACH) }, (_, i) => i * STEPS_EACH);
  return steps.map((d) => Array.from({ length: Number([count[d]].flat()[0]) }, (_, n) => legal[d]!.flat().slice(3 * n, 3 * n + 3) as Row)).filter((rows) => rows.length);
}
