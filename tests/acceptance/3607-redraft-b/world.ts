import { ENV_BEFORE_OTHER_SUITES_HELPERS_CLEAR_IT as CALLER_ENV } from '../511/caller-env.ts';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { logicBin, show, type JsonObject, type Program } from '../190/helpers.ts';
import { INTERFACE, circuitLib, layout, type CircuitLib } from '../3604/helpers.ts';
import { circuitProgram, writesOf } from '../3604/programs.ts';
import { binOf, putEvidence } from '../535/helpers.ts';
import { ALPHA, PANELS, PROCESSES, REPO, SESSIONS, openCanvasCore, tempDir, type CanvasCore } from '../411/helpers.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import { BOARD, LAMP, type Fix } from './circuits.ts';
import { PACK_ENTRY } from './documents.ts';

export type Obj = { [key: string]: any };
export const CHECK = 'circuit.drawn';
export const CHECK_ID = 'deepbuild/circuit';
const CHECK_DIR = join(REPO, 'packages', 'checks', 'circuit');
const RUN_DEADLINE = 600_000;

function underCallerHome<T>(make: () => T): T {
  const own = process.env['HOME'];
  process.env['HOME'] = CALLER_ENV['HOME'];
  try {
    return make();
  } finally {
    process.env['HOME'] = own;
  }
}

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

async function loadCircuitCheck(core: CanvasCore, docs: string[]): Promise<Obj> {
  const manifestPath = join(CHECK_DIR, 'deepbuild.json');
  expect(existsSync(manifestPath), `packages/checks/circuit holds the extension ${CHECK_ID}'s deepbuild.json`).toBe(true);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Obj;
  expect([manifest['id'], (manifest['checks'] ?? []).includes(CHECK)], `${CHECK_ID} registers ${CHECK}: ${show(manifest)}`).toEqual([CHECK_ID, true]);
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('world');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release = [{ id: CHECK_ID, version: String(manifest['version']), digest: hostEntry.packageDigest(CHECK_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, canvas: (call: Record<string, unknown>) => core.call(call),
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: CHECK_DIR, builtBy: null, grant: { docs } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${CHECK_ID} passes conformance at install: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${CHECK_ID} loads in the hub: ${show(load)}`).toBe('hub');
  return host;
}

export interface World { core: CanvasCore; host: Obj; L: CircuitLib; programs: Map<Fix, Program> }
let world: Promise<World> | undefined;
export function openWorld(docs: string[]): Promise<World> {
  world ??= (async () => {
    const { bin, programs } = underCallerHome(() => {
      const built = binOf();
      logicBin();
      return { bin: built, programs: new Map([LAMP, BOARD].map((f) => [f, circuitProgram(f, INTERFACE)])) };
    });
    for (const f of programs.keys()) layout(writesOf(f));
    const L = circuitLib();
    const evidence = tempDir('evidence');
    for (const p of programs.values()) putEvidence(evidence, p.bytes);
    putEvidence(evidence, Buffer.from(L.assets[L.ref.asset]!, 'base64'));
    const core = await openCanvasCore(bin, { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [PACK_ENTRY], docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])) });
    const listed = await core.call({ call: 'packs' }) as Obj;
    const row = ((listed['packs'] ?? []) as Obj[]).find((r) => r['pack'] === PACK_ENTRY['id'] && r['version'] === '2.1.0');
    expect(row?.['state'], `the canvas core reads deepbuild/circuit 2.1.0 installed: ${show(listed)}`).toBe('installed');
    return { core, host: await loadCircuitCheck(core, docs), L, programs };
  })();
  return world;
}

export async function presented(w: World, doc: string, document: JsonObject, what: string): Promise<{ at: string; reply: JsonObject }> {
  const reply = await w.core.call({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] }) as JsonObject;
  expect(reply['outcome'], `${what} is presented by the canvas core: ${show(reply['issues'] ?? reply)}`).toBe('presented');
  return { at: `${doc}@${String(reply['rev'])}`, reply };
}

export interface Found { code: string; [field: string]: unknown }
export type Drawn = CheckResult & { circuit?: { diagram?: string; changes?: { step: number; t: number }[]; found?: Found[] } };
export const foundOf = (r: Drawn, code: string): Found[] => (r.circuit?.found ?? []).filter((f) => f.code === code);
export const told = (r: Drawn): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => f.message).join(' | ').slice(0, 1500) || '(none)'}; circuit: ${show((r.circuit ?? null) as never)}`;

export async function runDrawn(w: World, at: string, f: Fix): Promise<Drawn> {
  const spec = { kind: CHECK, runner: CHECK_ID, inputs: [], depth: 'journey', oracle: 'code', contract: null, circuit: { doc: at, diagram: 'diagram', track: f.track, steps: f.steps } };
  return (await w.host['runCheck'](CHECK, spec, { checkout: tempDir('checkout'), deadline: RUN_DEADLINE })) as Drawn;
}
