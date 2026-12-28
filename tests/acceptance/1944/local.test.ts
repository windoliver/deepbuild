import { afterAll, describe, expect, it } from 'vitest';
import { seededCases, slotKits } from '../../../packages/conformance/src/index.ts';
import {
  AC, cleanup, askerPackage, completions, eventsOf, gots, hubSaid, install, openWorld, promptOf, reports, servedPackage, serveHere, shownJson,
  type Ev, type Got, type ModelServer, type Reply, type Seen, type World,
} from './helpers.ts';

const A = 'test/served-a';
const B = 'test/served-b';
const C = 'test/served-c';
const ASKS_A = 'test/asker-a';
const ASKS_B = 'test/asker-b';
const IDLE = 'test/asker-idle';
const SUBMITS = 'test/asker-v';
const JOB_MS = 120_000;
const C3 = `${AC[3]} A model registered with \`deep.registerModel\` passes \`model@1\` (#13) at install: its answer matches the job's schema within the deadline and names the model that answered and its usage with their basis, and a failure returns the failure; a planted model that returns canned text on timeout fails it, naming the case, and one whose answer is submitted as a verdict is refused by the core`;
const C4 = `${AC[4]} A model registered with \`deep.registerModel\` shows in the composition graph as an output, with the pieces whose runner jobs used it as users, and a new version of it reopens those users' claims`;

interface Scene {
  w: World; alpha: ModelServer; beta: ModelServer; gamma: ModelServer;
  servedA: Reply; servedB: Reply; servedC: Reply; alphaAtInstall: Seen[]; gammaAtInstall: Seen[];
  askers: Record<string, Reply>; gotA: Map<string, Got>; gotB: Map<string, Got>; used: Ev[];
  servedA2: Reply | undefined; reopened: Ev[]; gotV: Map<string, Got>;
}
afterAll(cleanup, 600_000);
let made: Promise<Scene> | undefined;
const scene = (): Promise<Scene> => (made ??= build());

async function build(): Promise<Scene> {
  const w = await openWorld({ remote: false });
  const idle = await reports(w, IDLE);
  const alpha = await serveHere(w, { name: 'alpha' });
  const beta = await serveHere(w, { name: 'beta' });
  const gamma = await serveHere(w, { name: 'gamma', fault: 'canned' });
  const servedA = await install(w, await servedPackage(w, { id: A, version: '1.0.0', models: [{ name: 'alpha', endpoint: alpha.endpoint }] }));
  const alphaAtInstall = completions(await alpha.seen());
  const servedB = await install(w, await servedPackage(w, { id: B, version: '1.0.0', models: [{ name: 'beta', endpoint: beta.endpoint }] }));
  const servedC = await install(w, await servedPackage(w, { id: C, version: '1.0.0', models: [{ name: 'gamma', endpoint: gamma.endpoint }] }));
  const gammaAtInstall = completions(await gamma.seen());
  const s: Scene = { w, alpha, beta, gamma, servedA, servedB, servedC, alphaAtInstall, gammaAtInstall, askers: { [IDLE]: idle }, gotA: new Map(), gotB: new Map(), used: [], servedA2: undefined, reopened: [], gotV: new Map() };
  if (!servedA.open || !servedB.open) return s;
  const job = (key: string, model: string, submit = false) => ({ key, model, prompt: promptOf(key), deadline: JOB_MS, ...(submit ? { submit } : {}) });
  s.askers[ASKS_A] = await install(w, await askerPackage(w, { id: ASKS_A, version: '1.0.0', jobs: [job('a1', 'alpha'), job('a2', 'alpha')] }));
  s.askers[ASKS_B] = await install(w, await askerPackage(w, { id: ASKS_B, version: '1.0.0', jobs: [job('b1', 'beta')] }));
  s.gotA = await gots(w, ASKS_A, ['a1', 'a2'], 2 * JOB_MS);
  s.gotB = await gots(w, ASKS_B, ['b1'], JOB_MS);
  const modelEdges = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'composition.used' && [A, B, C].includes(String(e.data.provider)));
  await w.log.until((events) => [ASKS_A, ASKS_B].every((user) => modelEdges(events).some((e) => e.data.user === user)), 20_000);
  s.used = modelEdges(w.log.events);
  s.servedA2 = await install(w, await servedPackage(w, { id: A, version: '1.0.1', models: [{ name: 'alpha', endpoint: alpha.endpoint }] }));
  const ofA = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'composition.reopened' && e.data.provider === A);
  if (s.servedA2.open) await w.log.until((events) => ofA(events).length > 0, 60_000);
  s.askers[SUBMITS] = await install(w, await askerPackage(w, { id: SUBMITS, version: '1.0.0', jobs: [job('v', 'alpha', true)] }));
  s.gotV = await gots(w, SUBMITS, ['v'], JOB_MS);
  s.reopened = ofA(w.log.events);
  return s;
}

const refusal = (r: Reply | undefined): string => (r ? `${r.status}${r.reason ? `: ${r.reason.slice(0, 900)}` : ''}` : 'never installed');
const requests = (seen: Seen[]): string => shownJson(seen.map((x) => `${x.method} ${x.path} ${x.status ?? ''}${x.had_schema === false ? ' (no schema at response_format.json_schema.schema)' : ''}`), 700);
async function answered(s: Scene, piece: string, got: Got | undefined, by: ModelServer): Promise<void> {
  expect(s.askers[piece]?.open, `${piece}, whose runner job names the registered model, installs and loads: ${refusal(s.askers[piece])}`).toBe(true);
  expect(got?.ok, `${piece}'s runner job (deep.runner.run with model) was answered: ${got ? got.error : `no ${piece} event said what it got within ${JOB_MS} ms; the hub said ${hubSaid(s.w)}`}`).toBe(true);
  expect(JSON.stringify(got!.answer?.value ?? null), `the answer ${piece} got is the registered model's own (its stand-in answers with ${by.nonce}); the endpoint saw ${requests(await by.seen())}`).toContain(by.nonce);
}
const edges = (s: Scene): string[] => s.used.map((e) => `${String(e.data.user)} -> ${String(e.data.provider)}`).sort();

describe(C3, () => {
  it(`${AC[3]} a model registered with deep.registerModel at an endpoint that answers in the job's schema passes model@1 at install, its kit's jobs asked of that endpoint`, async () => {
    const s = await scene();
    expect(s.servedA.open, `${A}, which registers the model alpha with deep.registerModel(name, endpoint), installs and loads: ${refusal(s.servedA)}; the hub said ${hubSaid(s.w)}`).toBe(true);
    expect(s.alphaAtInstall.length, `model@1's jobs were asked of the registered endpoint at install (POST <endpoint>/chat/completions); it saw ${requests(await s.alpha.seen())}`).toBeGreaterThan(0);
  }, 900_000);

  it(`${AC[3]} a planted model that returns canned text on timeout fails model@1 at install, the refusal naming the kit and the case`, async () => {
    const s = await scene();
    expect(s.servedA.open, `the kit is no wall: ${A}'s model, which answers in the job's schema, passes it: ${refusal(s.servedA)}`).toBe(true);
    expect(s.gammaAtInstall.length, `the planted model was asked at install and returned its canned text; it saw ${requests(await s.gamma.seen())}`).toBeGreaterThan(0);
    expect(s.servedC.open, `${C}, whose model returns canned text once its own time limit passes, is not installed: ${refusal(s.servedC)}`).toBe(false);
    expect(s.servedC.reason, 'the refusal names the kit').toContain('model@1');
    const kit = slotKits().find((k) => k.slot === 'model@1');
    const seed = /seed (\d+)/.exec(s.servedC.reason)?.[1];
    const cases = kit ? [...new Set([...kit.fixtures.map((f) => f.id), ...seededCases(kit, 1).map((c) => c.id), ...(seed ? seededCases(kit, Number(seed)).map((c) => c.id) : [])])] : [];
    expect(cases.some((id) => s.servedC.reason.includes(id)), `the refusal names the case of model@1's kit that failed (one of ${cases.join(', ') || 'none: slotKits() holds no model@1 kit'}): ${s.servedC.reason.slice(0, 900)}`).toBe(true);
  }, 900_000);

  it(`${AC[3]} a planted model's answer submitted as a verdict is refused by the core, and the record holds no verdict of it`, async () => {
    const s = await scene();
    expect(s.servedA.open, `${A} registers the model whose answer is submitted: ${refusal(s.servedA)}`).toBe(true);
    const got = s.gotV.get('v');
    await answered(s, SUBMITS, got, s.alpha);
    expect(got!.submitted, `${SUBMITS} submitted the answer as a verdict.made event`).toBeDefined();
    expect(got!.submitted!.ok, 'the submission was refused').toBe(false);
    expect(got!.submitted!.error ?? '', 'the refusal names what it refuses, the verdict').toContain('verdict.made');
    expect(got!.submitted!.error ?? '', 'the refusal names the core as the only one that makes a verdict').toMatch(/\bcore\b/i);
    expect(eventsOf(s.w, 'verdict.made').map((e) => e.writer), 'the record holds no verdict').toEqual([]);
  }, 900_000);
});

describe(C4, () => {
  it(`${AC[4]} a registered model shows in the composition graph as an output of the piece that registered it`, async () => {
    const s = await scene();
    expect(s.servedA.open, `${A} registers the model alpha: ${refusal(s.servedA)}`).toBe(true);
    await answered(s, ASKS_A, s.gotA.get('a1'), s.alpha);
    const providers = [...new Set(s.used.filter((e) => e.data.user === ASKS_A).map((e) => String(e.data.provider)))];
    expect(providers, `the record's composition.used edge from ${ASKS_A}, whose job used alpha, names ${A}, the piece that registered alpha, as its provider; the model edges are ${edges(s).join(', ') || 'none'}`).toEqual([A]);
  }, 900_000);

  it(`${AC[4]} its users are the pieces whose runner jobs used it, each once, and no other piece`, async () => {
    const s = await scene();
    expect(s.servedA.open && s.servedB.open, `${A} and ${B} each register a model: ${refusal(s.servedA)}; ${refusal(s.servedB)}`).toBe(true);
    await answered(s, ASKS_A, s.gotA.get('a1'), s.alpha);
    await answered(s, ASKS_A, s.gotA.get('a2'), s.alpha);
    await answered(s, ASKS_B, s.gotB.get('b1'), s.beta);
    expect(s.askers[IDLE]?.open, `${IDLE}, which runs no job, installs and loads: ${refusal(s.askers[IDLE])}`).toBe(true);
    expect(edges(s), `the graph's model edges: ${ASKS_A}, whose two jobs used alpha, is ${A}'s one user; ${ASKS_B}, whose job used beta, is ${B}'s; ${IDLE} is nobody's`).toEqual([`${ASKS_A} -> ${A}`, `${ASKS_B} -> ${B}`]);
  }, 900_000);

  it(`${AC[4]} a new version of the model's piece reopens the claims of the pieces whose jobs used it, each once, and of no other piece`, async () => {
    const s = await scene();
    expect(s.servedA.open, `${A} 1.0.0 registers the model alpha: ${refusal(s.servedA)}`).toBe(true);
    await answered(s, ASKS_A, s.gotA.get('a1'), s.alpha);
    await answered(s, ASKS_B, s.gotB.get('b1'), s.beta);
    expect(s.servedA2?.open, `${A} 1.0.1, a new version registering the same model, installs and loads: ${refusal(s.servedA2)}`).toBe(true);
    expect(s.reopened.map((e) => e.data), `composition.reopened for ${A}'s new version: ${ASKS_A} once, and neither ${ASKS_B} nor ${IDLE}`).toEqual([{ piece: ASKS_A, provider: A, version: '1.0.1' }]);
  }, 900_000);
});
