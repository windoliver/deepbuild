import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DIGEST, DOC, FOUR_MIB, MIB, SANDBOX_COUNTS, arr, board, checkCall, deepShow, environmentProblem, evalAt, framesOf, installPack,
  issuesOf, judgeRuns, num, obj, onMac, present, provided, rect, rewriteCall, rewritten, runShow, scenario, settle, show, str,
  useTemp, writePack, type Fixture, type JsonObject, type JsonValue, type ShowFeature,
} from '../238/helpers.ts';
import { QUAD_MESH, quadProviderOfAtLeast } from './program.ts';

const ID = '#238.fb1edf47';
const LIMIT_MS = 200;
const SEED = 238_238;
const WITH_PROVIDER_ITEM: ShowFeature[] = ['full', 'test-mesh-item'];
const WITH_SANDBOX: ShowFeature[] = ['full'];
const WITHOUT_SANDBOX: ShowFeature[] = ['full', 'test-leave-out-sandbox'];
const temp = useTemp();

interface Work { checks: number; links: number; rewrites: number; runs: number }
const workOf = (reply: JsonObject | undefined, what: string): Work => {
  const o = obj(reply, what);
  return { checks: num(o['checks'], `${what}.checks`), links: num(o['links'], `${what}.links`), rewrites: num(o['rewrites'], `${what}.rewrites`), runs: num(o['runs'], `${what}.runs`) };
};
const workBetween = (from: Work, to: Work): Work =>
  ({ checks: to.checks - from.checks, links: to.links - from.links, rewrites: to.rewrites - from.rewrites, runs: to.runs - from.runs });

const asFixture = (name: string, bytes: Buffer): Fixture => ({ name, bytes, b64: bytes.toString('base64'), functions: [] });
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function bigProviderPack(root: string, program: Buffer): ReturnType<typeof writePack> {
  return writePack(root, 'test', {
    name: 'bigpack', version: '1.0.0', license: 'MIT',
    description: 'A test pack of a #238 blind redraft: one provider, a program of over 1 MiB that writes a one-quad mesh.',
    requires: { core: '>=0.0.0', modules: { sandbox: '>=0.0.0' } },
    providers: { big: { program: sha256(program), params: {}, out: { mesh: { max_vertices: 4, closed: false } } } },
  }, { 'big.wasm': program });
}
const bigMeshItem = (id: string): JsonObject =>
  ({ id, kind: 'test.mesh@1', name: `Mesh ${id}`, order: 'a0', params: { mesh: { gen: 'bigpack.big', params: {} } } });
const namingBigProvider = (title: string, itemId: string): JsonObject =>
  board(title, [bigMeshItem(itemId)], { seed: SEED, packs: ['test/bigpack@1.0.0'], requires: { modules: { 'test.mesh': '^1' } } });

const errorsOf = (reply: JsonObject | undefined, what: string): string[] =>
  issuesOf(obj(reply, what), what).filter((i) => i.severity === 'error').map((i) => `${i.code}: ${i.what}`);
const expectPresented = (reply: JsonObject | undefined, what: string): void => {
  expect(obj(reply, what)['outcome'], `${what} is presented: ${show(reply)}`).toBe('presented');
  expect(errorsOf(reply, what), `${what} has no error issue`).toEqual([]);
};

const nodesOf = (reply: JsonObject | undefined, what: string): string[] =>
  arr(obj(reply, what)['nodes'], `${what}: nodes`).map((n, i) => {
    const node = obj(n, `${what}: nodes[${i}]`);
    return [node['module'], node['operator'], node['item']].map((v: JsonValue | undefined) => (v === undefined || v === null ? '-' : String(v))).join('|');
  }).sort();
const ranPerFrame = (reply: JsonObject | undefined, what: string): number[] =>
  arr(obj(reply, what)['frames'], `${what}: frames`).map((f, i) => num(obj(f, `${what}: frames[${i}]`)['ran'], `${what}: frames[${i}].ran`));

describe(`${ID} budgets: a 1 MB program rewritten once at check in under 200 ms, and no work for documents that name no program`, () => {
  it(`${ID} a provider of over 1 MiB is rewritten once at check and never again for a presentation, another document or a frame, and its rewrite takes under ${LIMIT_MS} ms on a fit reference Mac in five fresh runs after a warm-up`, (ctx) => {
    const program = quadProviderOfAtLeast(MIB);
    expect(program.length, 'the program is at least 1 MiB').toBeGreaterThanOrEqual(MIB);
    expect(program.length, 'and within the subset\'s 4 MiB').toBeLessThanOrEqual(FOUR_MIB);
    expect(WebAssembly.validate(new Uint8Array(program)), 'the program is valid WebAssembly').toBe(true);

    const { pack } = bigProviderPack(temp(), program);
    const replies = runShow(deepShow(WITH_PROVIDER_ITEM), scenario(temp(), [
      SANDBOX_COUNTS,
      installPack(pack),
      SANDBOX_COUNTS,
      present(DOC.a, namingBigProvider('Big A', 'mesh-a')),
      SANDBOX_COUNTS,
      present(DOC.a, namingBigProvider('Big A', 'mesh-a')),
      framesOf(DOC.a, 30),
      present(DOC.b, namingBigProvider('Big B', 'mesh-b')),
      framesOf(DOC.b, 30),
      SANDBOX_COUNTS,
      provided(DOC.a),
    ]));
    const [start, install, installed, firstCheck, checked, again, framesA, other, framesB, end, made] = replies;
    expect(obj(install, 'install_pack')['outcome'], `test/bigpack@1.0.0 installs: ${show(install)}`).toBe('installed');
    expectPresented(firstCheck, 'the first presentation of the document naming the provider');
    expectPresented(again, 'the same document presented again');
    expectPresented(other, 'another document naming the provider with the same seed and params');
    expect(ranPerFrame(framesA, 'frames of the first document'), 'thirty frames played').toHaveLength(30);
    expect(ranPerFrame(framesB, 'frames of the other document'), 'thirty frames played').toHaveLength(30);

    const rows = arr(obj(made, 'provided')['provided'], 'provided: provided').map((r, i) => obj(r, `provided[${i}]`));
    const row = rows.find((r) => r['provider'] === 'bigpack.big');
    expect(row, `the document's check took the provider's output: ${show(made)}`).toBeDefined();
    expect(row!['trap'], 'the provider ran without a trap').toBeNull();
    expect(str(row!['key'], 'provided key'), 'its output is kept by content key').toMatch(DIGEST);
    const mesh = obj(obj(row!['out'], 'provided out')['mesh'], 'provided out.mesh');
    expect(mesh['positions'], 'the provider\'s own quad reached the document').toEqual(QUAD_MESH.positions);
    expect(mesh['indices'], 'with its indices').toEqual(QUAD_MESH.indices);

    const whole = workBetween(workOf(start, 'sandbox at start'), workOf(end, 'sandbox at the end'));
    expect(whole.rewrites, `the program was rewritten exactly once in the process: ${JSON.stringify(whole)}`).toBe(1);
    const toFirstCheck = workBetween(workOf(start, 'sandbox at start'), workOf(checked, 'sandbox after the first check'));
    expect(toFirstCheck.runs, `the provider ran at check by the end of the first presentation: ${JSON.stringify(toFirstCheck)}`).toBeGreaterThanOrEqual(1);
    const documentCheck = workBetween(workOf(installed, 'sandbox after install'), workOf(checked, 'sandbox after the first check'));
    expect(documentCheck.runs, `the document's check ran the provider at most once, for its one content key: ${JSON.stringify(documentCheck)}`).toBeLessThanOrEqual(1);
    const afterFirstCheck = workBetween(workOf(checked, 'sandbox after the first check'), workOf(end, 'sandbox at the end'));
    expect(afterFirstCheck, 'presenting it again, another document with the same content key and sixty frames check, rewrite and run nothing')
      .toEqual({ checks: 0, links: 0, rewrites: 0, runs: 0 });

    const fixture = asFixture('big_provider', program);
    const [check, warm] = onMac([checkCall(fixture), rewriteCall(fixture)]);
    expect(obj(check, 'check')['ok'], `the sandbox module's check admits the program: ${show(check)}`).toBe(true);
    const first = rewritten(warm!, 'the warm-up rewrite');
    expect(first.hash, 'the rewrite names its output by sha256').toMatch(DIGEST);
    const problem = environmentProblem();
    if (problem) ctx.skip(`INCONCLUSIVE (a reading only, ${first.ms.toFixed(1)} ms): ${problem}`);
    const runs = [1, 2, 3, 4, 5].map((k) => {
      const run = rewritten(onMac([rewriteCall(fixture)])[0]!, `fresh rewrite ${k}`);
      expect(run.hash, `fresh rewrite ${k} gives the same bytes`).toBe(first.hash);
      return run.ms;
    });
    settle(ctx, [judgeRuns(`${ID} rewriting a ${program.length}-byte program (ms)`, runs, LIMIT_MS)]);
  }, 3_600_000);

  it(`${ID} a document that names no program gains no work at check or per frame from the sandbox module: the same nodes at check and per frame as the build without it, and no check, link, rewrite or run`, () => {
    const plain = board('Plain', [rect('r-1', [20, 20, 200, 100], 'a0'), rect('r-2', [260, 40, 120, 160], 'a1')], { seed: SEED });
    const calls = [present(DOC.a, plain), evalAt(DOC.a, 0), framesOf(DOC.a, 30), SANDBOX_COUNTS];
    const [withPresent, withEval, withFrames, withWork] = runShow(deepShow(WITH_SANDBOX), scenario(temp(), calls));
    const [withoutPresent, withoutEval, withoutFrames, withoutWork] = runShow(deepShow(WITHOUT_SANDBOX), scenario(temp(), calls));
    expect(obj(withWork, 'sandbox with it')['version'], `the full build seals the sandbox module: ${show(withWork)}`).toEqual(expect.any(String));
    expect(obj(withoutWork, 'sandbox without it')['version'], `the build left without it holds no sandbox module: ${show(withoutWork)}`).toBeNull();
    expectPresented(withPresent, 'the plain document, with the sandbox module');
    expectPresented(withoutPresent, 'the plain document, without the sandbox module');

    expect(nodesOf(withEval, 'eval with the sandbox module'), 'its check evaluates the nodes it evaluates without the sandbox module')
      .toEqual(nodesOf(withoutEval, 'eval without the sandbox module'));
    const withRan = ranPerFrame(withFrames, 'frames with the sandbox module');
    expect(withRan, 'thirty frames played').toHaveLength(30);
    expect(withRan, 'each frame runs the nodes it runs without the sandbox module').toEqual(ranPerFrame(withoutFrames, 'frames without the sandbox module'));
    expect(workOf(withWork, 'sandbox with it'), 'the sandbox module checked, linked, rewrote and ran nothing').toEqual({ checks: 0, links: 0, rewrites: 0, runs: 0 });
  }, 3_600_000);
});
