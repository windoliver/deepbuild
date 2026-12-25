import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, bake, checked, deepPhysics, query, resultOf, show, type JsonObject, type JsonValue } from '../1919/helpers.ts';
import { DROP_HEIGHT, FLICKS, LAUNCH_SPEED, LANDING_TIME, RAMP_ANGLE, RAMP_RATE, RAMP_SPAN, X_AT_LANDING, launchWorld, patched, rampWorld, rangeTarget, type Op, type Param, type Target } from './worlds.ts';

export { prebuild, show, type JsonObject } from '../1919/helpers.ts';

export const AC = {
  1: '#4241.aada202e', 2: '#4241.eea4b95c', 3: '#4241.7a508ea5', 4: '#4241.c1496c90', 5: '#4241.d6d4afe4', 6: '#4241.20a2d16e', 7: '#4241.e15a509f',
} as const;
export const TIMEOUT = 600_000;
export const FIT_DIR = join(REPO, 'packages', 'jobs', 'fit');
export const FIT_KIND = 'fit.world';
export const PATCH_CHECK = 'fit.patch';
export const PLANT_ENV = 'DEEP_4241_PLANT';
export const TRIALS_ENV = 'DEEP_4241_TRIALS';
export type Plant = 'finish-order' | 'start-as-met' | 'moves-another-body';

type Any = { [key: string]: any };

delete process.env[PLANT_ENV];
delete process.env[TRIALS_ENV];

const made: string[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-4241-${tag}-`)));
  made.push(dir);
  return dir;
}

export interface Hub { host: Any; writes: Any[] }
export async function openHub(): Promise<Hub> {
  expect(existsSync(join(FIT_DIR, 'deepbuild.json')), 'the job kind fit.world is a first-party job package at packages/jobs/fit').toBe(true);
  const { openExtensionHost, openTrust } = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await openTrust({ record, now: Date.now });
  const writes: Any[] = [];
  const host = await openExtensionHost({
    record, asks, supervisor, trust, home, release: [], now: Date.now,
    replica: async (call: Any) => { writes.push(call); return { ok: false, error: { code: 'refused', message: 'this hub holds no document' } }; },
  } as unknown as Parameters<typeof openExtensionHost>[0]) as unknown as Any;
  closers.push(async () => {
    await host['close']().catch(() => undefined);
    await supervisor.close().catch(() => undefined);
    await record.close().catch(() => undefined);
  });
  await host['ready']();
  const installed = await host['install']({ from: FIT_DIR, builtBy: null, grant: {} });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `packages/jobs/fit passes its conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status, `packages/jobs/fit loads: ${show(load)}`).toBe('loaded');
  return { host, writes };
}

export interface Ask { world: JsonObject; params: Param[]; targets: Target[]; bakes: number; seed: number; plant?: Plant; trials?: number }
export interface Bound { path: string; bound: 'min' | 'max'; value: number }
export interface Fit { patch: Op[]; loss: number; readings: { probe: JsonObject; value: number | null }[]; bakes: number; stop: string; not_recoverable: string[]; at_bound?: Bound[] }
export interface Fitted { fit: Fit; sha256: string; outputs: Record<string, Uint8Array>; ms: number; given: { params: JsonObject; world: Buffer }; tool: string }

export async function fitWorld(hub: Hub, ask: Ask): Promise<Fitted> {
  const listed = (hub.host['jobs']() as Any[]).find((k) => k['kind'] === FIT_KIND);
  const tool = listed?.['tools']?.[0]?.['tool'] as string;
  expect(tool, `the host lists a tool of the job kind ${FIT_KIND}`).toBeTypeOf('string');
  const { params, targets, bakes, seed } = ask;
  const checkedParams = hub.host['jobParams'](FIT_KIND, { params, targets, bakes, seed }) as JsonObject;
  const world = Buffer.from(JSON.stringify(ask.world));
  if (ask.plant) process.env[PLANT_ENV] = ask.plant;
  if (ask.trials) process.env[TRIALS_ENV] = String(ask.trials);
  const at = performance.now();
  let outputs: Record<string, Uint8Array>;
  try {
    outputs = await hub.host['runJobTool'](tool, FIT_KIND, checkedParams, { world });
  } finally {
    delete process.env[PLANT_ENV];
    delete process.env[TRIALS_ENV];
  }
  const ms = performance.now() - at;
  expect(Object.keys(outputs), 'the job answers one output, fit').toEqual(['fit']);
  const bytes = Buffer.from(outputs['fit']!);
  const fit = JSON.parse(bytes.toString('utf8')) as Fit;
  expect(Number.isFinite(fit.loss) && fit.loss >= 0, `the loss is a number of at least 0: ${show(fit as unknown as JsonValue)}`).toBe(true);
  expect(fit.readings.map((r) => r.probe), 'one reading a target, in the targets\' order').toEqual(targets.map((t) => t.probe));
  return { fit, sha256: createHash('sha256').update(bytes).digest('hex'), outputs, ms, given: { params: checkedParams, world }, tool };
}

export async function checkPatch(hub: Hub, ran: Fitted): Promise<Any> {
  const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');
  const spec = {
    kind: PATCH_CHECK, runner: ran.tool, inputs: [], depth: 'job', oracle: 'code', contract: null,
    outputs: { fit: base64(ran.outputs['fit']!) }, job: { params: ran.given.params, inputs: { world: base64(ran.given.world) } },
  };
  return (await hub.host['runCheck'](PATCH_CHECK, spec, { checkout: tempDir('checkout'), deadline: TIMEOUT })) as Any;
}

export interface OwnReading { verdict: string; value: number | null; what: string }
export function ownReadings(world: JsonObject, steps: number, targets: Target[]): OwnReading[] {
  const store = tempDir('store');
  const calls = targets.map((t) => query(world, store, t.probe, { value: t.value }, { steps, tolerance: t.tolerance }));
  const [baked, ...replies] = deepPhysics([bake(world, steps, { store, read: [] }), ...calls]);
  expect(baked?.['ok'], `the patched world bakes: ${show(baked)}`).toBe(true);
  return replies.map((reply, i) => {
    const c = checked(reply, `target ${i}`);
    return { verdict: c.verdict, value: c.result?.value ?? null, what: c.what };
  });
}

export function notMetByItsOwnBake(fit: Fit, world: JsonObject, steps: number, targets: Target[]): string[] {
  const own = ownReadings(patched(world, fit.patch), steps, targets);
  return [
    ...(fit.stop === 'met' ? [] : [`the job stops as ${fit.stop}, not met`]),
    ...own.flatMap((r, i) => [
      ...(r.verdict === 'PASS' ? [] : [`target ${i} on the patched world's own bake: ${r.verdict}, ${r.what}`]),
      ...(r.value !== null && fit.readings[i]?.value === r.value ? [] : [`the job reads ${fit.readings[i]?.value} for target ${i} where the patched world's own bake reads ${r.value}`]),
    ]),
  ];
}

export const LAUNCH_STEPS = 480;
export const START_SPEED = 7;
export const SPEED_PARAM: Param = { path: LAUNCH_SPEED, min: 5, max: 20 };
export const launchAsk = (more: Partial<Ask> = {}): Ask =>
  ({ world: launchWorld(START_SPEED), params: [SPEED_PARAM], targets: [rangeTarget(10)], bakes: 40, seed: 4241, ...more });

export const RAMP_STEPS = RAMP_SPAN * RAMP_RATE;
export function rampAsk(): Ask {
  const known = rampWorld(30, 1);
  const store = tempDir('known');
  const [baked, x, t] = deepPhysics([
    bake(known, RAMP_STEPS, { store, read: [] }),
    ...[X_AT_LANDING, LANDING_TIME].map((probe) => query(known, store, probe, { value: 0 }, { steps: RAMP_STEPS })),
  ]);
  expect(baked?.['ok'], `the known world bakes: ${show(baked)}`).toBe(true);
  const value = (reply: JsonObject | undefined, what: string): number => {
    const read = resultOf(checked(reply, what), what).value;
    expect(read, `${what} has a value`).not.toBeNull();
    return read!;
  };
  return {
    world: rampWorld(15, 1.8),
    params: [{ path: RAMP_ANGLE, min: 5, max: 60 }, { path: DROP_HEIGHT, min: 0.3, max: 3 }],
    targets: [
      { probe: X_AT_LANDING, value: value(x, 'where the ball first meets the floor'), tolerance: 0.02 },
      { probe: LANDING_TIME, value: value(t, 'when the ball first meets the floor'), tolerance: 0.05 * FLICKS },
    ],
    bakes: 200,
    seed: 4241,
  };
}

export function withinBudget(ms: number, limitMs: number): { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; why: string } {
  const [load, cores] = [loadavg()[0]!, availableParallelism()];
  const why = `${Math.round(ms)} ms against ${limitMs} ms, load ${load.toFixed(1)} on ${cores} cores`;
  if (ms < limitMs) return { status: 'PASS', why };
  return { status: load > cores ? 'INCONCLUSIVE' : 'FAIL', why };
}
