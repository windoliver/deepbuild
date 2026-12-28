import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { ENV_BEFORE_OTHER_SUITES_HELPERS_CLEAR_IT as CALLER_ENV } from '../511/caller-env.ts';
import { ALPHA, PANELS, PROCESSES, REPO, SESSIONS, openCanvasCore, tempDir, type CanvasCore } from '../411/helpers.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import type { Program } from '../190/helpers.ts';
import { INTERFACE, circuitLib, layout, type CircuitLib } from '../3604/helpers.ts';
import { circuitProgram, writesOf } from '../3604/programs.ts';
import { binOf, putEvidence } from '../535/helpers.ts';
import type { Fix } from './circuits.ts';
import { PACK_ENTRY } from './helpers.ts';

export type Obj = { [key: string]: any };
export const RUNNER = 'deepbuild/circuit';
export const CHECK = 'circuit.drawn';
export const WIRE = 'circuit.drawn.wire', STATE = 'circuit.drawn.state', ARROW = 'circuit.drawn.arrow';
const CHECKS_DIR = join(REPO, 'packages', 'checks', 'circuit');
const RUN_DEADLINE = 600_000;
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function checksManifest(): Obj {
  const path = join(CHECKS_DIR, 'deepbuild.json');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Obj) : {};
}

function asCaller<T>(build: () => T): T {
  const temporary = process.env['HOME'];
  process.env['HOME'] = CALLER_ENV['HOME'];
  try {
    return build();
  } finally {
    process.env['HOME'] = temporary;
  }
}

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

async function loadCircuitCheck(core: CanvasCore, docs: readonly string[]): Promise<Obj> {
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
  const release = [{ id: RUNNER, version: String(checksManifest()['version']), digest: hostEntry.packageDigest(CHECKS_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, canvas: (call: Record<string, unknown>) => core.call(call),
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: CHECKS_DIR, builtBy: null, grant: { docs: [...docs] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${RUNNER} passes conformance at install: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${RUNNER} loads in the hub: ${show(load)}`).toBe('hub');
  return host;
}

export interface World { core: CanvasCore; host: Obj; L: CircuitLib; programs: Map<Fix, Program> }
let world: Promise<World> | undefined;
export function openWorld(fixtures: Fix[], docs: readonly string[]): Promise<World> {
  world ??= (async () => {
    const m = checksManifest();
    expect([m['id'], Array.isArray(m['checks']) && m['checks'].includes(CHECK)], `packages/checks/circuit holds the extension ${RUNNER}, whose manifest lists the check ${CHECK}`).toEqual([RUNNER, true]);
    const built = asCaller(() => {
      const L = circuitLib();
      const programs = new Map(fixtures.map((f) => { layout(writesOf(f)); return [f, circuitProgram(f, INTERFACE)] as const; }));
      return { L, programs, bin: binOf() };
    });
    const evidence = tempDir('evidence');
    for (const p of built.programs.values()) putEvidence(evidence, p.bytes);
    putEvidence(evidence, Buffer.from(built.L.assets[built.L.ref.asset]!, 'base64'));
    const core = await openCanvasCore(built.bin, { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [PACK_ENTRY], docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])) });
    return { core, host: await loadCircuitCheck(core, docs), L: built.L, programs: built.programs };
  })();
  return world;
}

export async function present(w: World, doc: string, document: Obj, what: string): Promise<{ at: string; reply: Obj }> {
  const reply = await w.core.call({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] }) as Obj;
  expect(reply['outcome'], `${what} is presented by the canvas core: ${show(reply['issues'] ?? reply, 3000)}`).toBe('presented');
  return { at: `${doc}@${String(reply['rev'])}`, reply };
}

export interface Found { code: string; [field: string]: unknown }
export type Result = CheckResult & { circuit?: Obj & { found?: Found[] } };
export const told = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 2000) || '(none)'}; circuit: ${show({ ...r.circuit, found: (r.circuit?.found ?? []).slice(0, 8) })}`;
export const foundOf = (r: Result, code: string): Found[] => (r.circuit?.found ?? []).filter((f) => f.code === code);
export const specOf = (input: Obj): Obj => ({ kind: CHECK, runner: RUNNER, inputs: [], depth: 'journey', oracle: 'code', contract: null, circuit: input });
export async function runDrawn(w: World, input: Obj): Promise<Result> {
  return (await w.host['runCheck'](CHECK, specOf(input), { checkout: tempDir('checkout'), deadline: RUN_DEADLINE })) as Result;
}
