import { ENV_BEFORE_OTHER_SUITES_HELPERS_CLEAR_IT as CALLER_ENV } from '../511/caller-env.ts';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { ALPHA, PANELS, PROCESSES, SESSIONS, openCanvasCore, tempDir, type CanvasCore } from '../411/helpers.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import { TIMEOUT, logicBin } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { REPO, binOf, show, type JsonObject } from '../535/helpers.ts';
import { PACK, docId } from './helpers.ts';

export { TIMEOUT };
export type Obj = { [key: string]: any };
export const CHECK = 'circuit.drawn';
export const CHECK_ID = 'deepbuild/circuit';
export const CHECK_DIR = join(REPO, 'packages', 'checks', 'circuit');
export const HUB_DOCS = Array.from({ length: 12 }, (_, i) => docId(400 + i));
const RUN_DEADLINE = 600_000;

export function prebuildHub(): void {
  beforeAll(() => {
    const home = process.env['HOME'];
    process.env['HOME'] = CALLER_ENV['HOME'];
    try {
      for (const build of [binOf, logicBin, () => assemble('hub3607', '(module)')]) try { build(); } catch { continue; }
    } finally {
      process.env['HOME'] = home;
    }
  }, TIMEOUT);
}

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

export interface Hub { core: CanvasCore; host: Obj; evidence: string }
let opened: Promise<Hub> | undefined;
export function openHub(): Promise<Hub> {
  opened ??= (async () => {
    expect(existsSync(join(CHECK_DIR, 'deepbuild.json')), `the check package ${CHECK_ID} is in the checkout at packages/checks/circuit/deepbuild.json`).toBe(true);
    const evidence = tempDir('evidence3607');
    const core = await openCanvasCore(binOf(), {
      evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [{ id: PACK.id, dir: PACK.dir }],
      docs: Object.fromEntries(HUB_DOCS.map((d) => [d, { panel: 'main' }])),
    });
    closers.push(async () => core.close());
    const hostEntry = await import('../../../packages/extension-host/src/index.ts');
    const { openRecord } = await import('../../../packages/record/src/index.ts');
    const { openAsks } = await import('../../../packages/asks/src/index.ts');
    const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
    const dir = tempDir('hub3607');
    const home = join(dir, 'deepbuild');
    mkdirSync(home, { recursive: true });
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    const trust = await hostEntry.openTrust({ record, now: Date.now });
    const manifest = JSON.parse(readFileSync(join(CHECK_DIR, 'deepbuild.json'), 'utf8')) as Obj;
    const release = [{ id: CHECK_ID, version: String(manifest['version']), digest: hostEntry.packageDigest(CHECK_DIR) }];
    const host = await hostEntry.openExtensionHost({
      record, asks, supervisor: sup, trust, home, release, now: Date.now, canvas: (call: Record<string, unknown>) => core.call(call),
    } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
    closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
    await host['ready']();
    const installed = await host['install']({ from: CHECK_DIR, builtBy: null, grant: { docs: HUB_DOCS } });
    const conformance = await host['check'](installed);
    expect(conformance.passed, `${CHECK_ID} passes conformance at install: ${show(conformance)}`).toBe(true);
    const load = await host['load'](installed);
    expect(load.status === 'loaded' && load.place, `${CHECK_ID} loads in the hub: ${show(load)}`).toBe('hub');
    return { core, host, evidence };
  })();
  return opened;
}

export async function present(h: Hub, doc: string, document: JsonObject, what: string): Promise<{ at: string; shown: JsonObject }> {
  const shown = await h.core.call({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] }) as JsonObject;
  expect(shown['outcome'], `${what} is presented by the canvas core: ${show(shown['issues'] ?? shown, 2000)}`).toBe('presented');
  return { at: `${doc}@${String(shown['rev'])}`, shown };
}

export interface Found { code: string; [field: string]: unknown }
export type Drawn = CheckResult & { circuit?: { diagram?: string; changes?: { step: number; t: number }[]; found?: Found[] } };
export const drawnSpec = (input: JsonObject): JsonObject => ({ kind: CHECK, runner: CHECK_ID, inputs: [], depth: 'journey', oracle: 'code', contract: null, circuit: input });
export async function runDrawn(h: Hub, input: JsonObject): Promise<Drawn> {
  return (await h.host['runCheck'](CHECK, drawnSpec(input), { checkout: tempDir('checkout3607'), deadline: RUN_DEADLINE })) as Drawn;
}
export const foundOf = (r: Drawn, code: string): Found[] => (r.circuit?.found ?? []).filter((f) => f.code === code);
export const told = (r: Drawn): string => show({ outcome: r.outcome, failures: r.failures?.map((f) => f.message), circuit: r.circuit ?? null } as never, 3000);
