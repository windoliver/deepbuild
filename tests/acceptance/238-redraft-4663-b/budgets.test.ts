import { execFileSync, spawnSync } from 'node:child_process';
import { availableParallelism, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  DOC, FOUR_MIB, REPO, SANDBOX_COUNTS, arr, assembleText, baseDeepShow, board, checkCall, deepShow, framesOf, installPack, judgeRuns, macSandbox,
  mergeBase, num, obj, onMac, prebuild, present, provided, rect, rewriteCall, rewritten, runShow, scenario, settle, sha256, show, str, useTemp, writePack,
  type Fixture, type JsonObject, type ShowFeature,
} from '../238/helpers.ts';

const ID = '#238.fb1edf47';
const UNDER_MS = 200;
const ONE_MB = 1_000_000;
const FLICKS_PER_SECOND = 705_600_000;
const FRAMES = 30;
const PER_FRAME_TWIN = 'board_runs_program_per_frame';
const WITH_PROVIDER: ShowFeature[] = ['full', 'test-leave-out-logic', 'test-mesh-item'];
const WITH_SANDBOX: ShowFeature[] = ['full'];
const WITHOUT_SANDBOX: ShowFeature[] = ['full', 'test-leave-out-sandbox'];
const REFERENCE_MACS = [
  { model: 'Mac15,7', chip: 'Apple M3 Pro', gib: 36 },
  { model: 'Mac15,12', chip: 'Apple M3', gib: 16 },
  { model: 'Mac17,10', chip: 'Apple M5 Max', gib: 64 },
  { model: 'Mac18,1', chip: 'Apple M6', gib: 32 },
];

prebuild(() => { macSandbox(); });
const temp = useTemp();

const QUAD_TEMPLATE = '\\04\\00\\00\\00\\06\\00\\00\\00' + [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1],
].flat().map(f32Escaped).join('') + [0, 0, 1, 0, 1, 1, 0, 1].map(f32Escaped).join('') + [0, 1, 2, 0, 2, 3].map(u32Escaped).join('');

function f32Escaped(value: number): string {
  const b = Buffer.alloc(4);
  b.writeFloatLE(value);
  return [...b].map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
}
function u32Escaped(value: number): string {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value);
  return [...b].map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
}

function oneMegabyteQuadProvider(): Fixture {
  const unit = '(i32.store (i32.const 8192) (i32.add (i32.load (i32.const 8192)) (i32.mul (local.get $i) (i32.const 7))))';
  const bodies = Array.from({ length: 800 }, (_, k) =>
    `(func $p${k} (local $i i32) (loop $l ${unit.repeat(72)} (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $l (i32.lt_u (local.get $i) (i32.const 2)))))`);
  return assembleText('one_mb_quad', `(module
  (memory (export "memory") 1 1)
  (global (export "params_at") i32 (i32.const 61440))
  (global (export "assets_at") i32 (i32.const 62464))
  (global (export "out_at") i32 (i32.const 4096))
  (data (i32.const 1024) "${QUAD_TEMPLATE}")
  (func $gen (export "gen") (param $seed i64) (result i32)
    (call $p0)
    (memory.copy (i32.const 4096) (i32.const 1024) (i32.const 160))
    (i32.const 0))
  ${bodies.join('\n  ')})`);
}

function bigPack(root: string, program: Fixture): string {
  const { pack } = writePack(root, 'test', {
    name: 'bigpack', version: '1.0.0', license: 'MIT',
    description: 'A test pack of a #238 redraft: one provider whose program is a megabyte of code and writes a one-quad mesh.',
    requires: { core: '>=0.0.0', modules: { sandbox: '>=0.0.0' } },
    providers: { quad: { program: sha256(program.bytes), params: {}, out: { mesh: { max_vertices: 4, closed: false } } } },
  }, { 'quad.wasm': program.bytes });
  return pack.dir;
}

const slider: JsonObject = { kind: 'slider', class: 'document', label: 'Gain', role: 'slider', range: [0, 10], default: 5, increment: 1 };
const meshOf = (id: string): JsonObject => ({ id, kind: 'test.mesh@1', name: `Mesh ${id}`, order: 'a5', params: { mesh: { gen: 'bigpack.quad', params: {} } } });
function providerBoard(title: string, rectX: number): JsonObject {
  return board(title, [meshOf('mesh-1'), rect('r-1', [rectX, 20, 120, 80], 'a0')], {
    packs: ['test/bigpack@1.0.0'], requires: { modules: { 'test.mesh': '^1' } }, controls: { gain: slider },
  });
}
const plainBoard = (): JsonObject =>
  board('Plain', [rect('r-1', [20, 20, 200, 100], 'a0'), rect('r-2', [260, 40, 120, 160], 'a1')], { controls: { gain: slider } });

const evalAtFrame = (doc: string, k: number): JsonObject => ({ call: 'eval', doc, t: (k * FLICKS_PER_SECOND) / FRAMES });
const evaluatedFrames = (doc: string): JsonObject[] => Array.from({ length: FRAMES + 1 }, (_, k) => evalAtFrame(doc, k));

interface SandboxCounts { checks: number; links: number; rewrites: number; runs: number }
const COUNT_NAMES = ['checks', 'links', 'rewrites', 'runs'] as const;
function sandboxCounts(reply: JsonObject | undefined, what: string): SandboxCounts {
  const o = obj(reply, what);
  expect(o['module'], `${what} is the sandbox module's own count: ${show(o)}`).toBe('sandbox');
  const out = { checks: 0, links: 0, rewrites: 0, runs: 0 };
  for (const name of COUNT_NAMES) out[name] = num(o[name], `${what}.${name}`);
  return out;
}
function sandboxWorkBetween(before: SandboxCounts, after: SandboxCounts, allowed: Partial<SandboxCounts>, span: string): string[] {
  return COUNT_NAMES.flatMap((name) => {
    const want = allowed[name];
    const rose = after[name] - before[name];
    return want === undefined || rose === want ? [] : [`sandbox ${name} rose by ${rose} ${span}, where ${want} is allowed`];
  });
}
const NONE: SandboxCounts = { checks: 0, links: 0, rewrites: 0, runs: 0 };

function presentedIn(reply: JsonObject | undefined, what: string): void {
  expect(obj(reply, what)['outcome'], `${what} is presented: ${show(reply)}`).toBe('presented');
}
function nodesAtCheck(reply: JsonObject | undefined, what: string): string[] {
  return arr(obj(reply, what)['nodes'], `${what}.nodes`).map((n, i) => {
    const o = obj(n, `${what}.nodes[${i}]`);
    return `${str(o['operator'], `${what}.nodes[${i}].operator`)}|${o['item'] === null || o['item'] === undefined ? '-' : String(o['item'])}`;
  }).sort();
}
function nodesRanPerFrame(reply: JsonObject | undefined, what: string): number[] {
  return arr(obj(reply, what)['frames'], `${what}.frames`).map((f, i) => num(obj(f, `${what}.frames[${i}]`)['ran'], `${what}.frames[${i}].ran`));
}

function providerScenario(packDir: string, planted?: string): JsonObject {
  const calls: JsonObject[] = [
    SANDBOX_COUNTS,
    installPack({ id: 'test/bigpack', version: '1.0.0', dir: packDir }),
    present(DOC.a, providerBoard('Quad A', 20)),
    SANDBOX_COUNTS,
    present(DOC.a, providerBoard('Quad A', 140)),
    present(DOC.b, providerBoard('Quad B', 60)),
    ...evaluatedFrames(DOC.a),
    framesOf(DOC.a, FRAMES),
    SANDBOX_COUNTS,
    provided(DOC.a),
  ];
  return { ...scenario(temp(), calls), ...(planted ? { planted } : {}) };
}
function onceAtCheckFailures(replies: JsonObject[], what: string): string[] {
  const last = replies.length - 1;
  const before = sandboxCounts(replies[0], `${what}: sandbox before the pack`);
  const afterFirst = sandboxCounts(replies[3], `${what}: sandbox after the first presentation`);
  const atEnd = sandboxCounts(replies[last - 1], `${what}: sandbox after the frames`);
  return [
    ...sandboxWorkBetween(before, atEnd, { rewrites: 1, runs: 1 }, `${what}: from before the pack to the end`),
    ...sandboxWorkBetween(afterFirst, atEnd, NONE, `${what}: after the first check, across a second revision, another document naming the same provider and ${FRAMES + 1} evaluated frames`),
  ];
}

function plainScenario(planted?: string): JsonObject {
  const calls: JsonObject[] = [
    SANDBOX_COUNTS,
    present(DOC.a, plainBoard()),
    SANDBOX_COUNTS,
    { call: 'eval', doc: DOC.a, t: 0 },
    ...evaluatedFrames(DOC.a),
    framesOf(DOC.a, FRAMES),
    SANDBOX_COUNTS,
  ];
  return { ...scenario(temp(), calls), ...(planted ? { planted } : {}) };
}
const PLAIN_EVAL = 3;
const PLAIN_FRAMES = PLAIN_EVAL + FRAMES + 2;
function noSandboxWorkFailures(replies: JsonObject[], what: string): string[] {
  const before = sandboxCounts(replies[0], `${what}: sandbox before the check`);
  const afterCheck = sandboxCounts(replies[2], `${what}: sandbox after the check`);
  const atEnd = sandboxCounts(replies[replies.length - 1], `${what}: sandbox after the frames`);
  return [
    ...sandboxWorkBetween(before, afterCheck, NONE, `${what}: at the check of a document that names no program`),
    ...sandboxWorkBetween(afterCheck, atEnd, NONE, `${what}: across ${FRAMES + 1} evaluated frames and ${FRAMES} played frames`),
  ];
}

function sourceMatchesMergeBase(base: string): boolean {
  const diff = spawnSync('git', ['diff', '--quiet', base, '--', '.', ':(exclude)tests'], { cwd: REPO, encoding: 'utf8' });
  return diff.status === 0;
}

function fitReferenceMacProblem(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const read = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
  const model = read('sysctl', '-n', 'hw.model');
  const chip = read('sysctl', '-n', 'machdep.cpu.brand_string');
  const gib = Math.round(Number(read('sysctl', '-n', 'hw.memsize')) / 2 ** 30);
  if (!REFERENCE_MACS.some((m) => m.model === model && m.chip === chip && m.gib === gib)) return `not a reference Mac: ${model}, ${chip}, ${gib} GiB`;
  if (/^\s*lowpowermode\s+1/m.test(read('pmset', '-g'))) return 'Low Power Mode is on';
  const therm = read('pmset', '-g', 'therm');
  if ([...therm.matchAll(/_Limit\s*=\s*(\d+)/g)].some((m) => Number(m[1]) < 100) || !/No thermal warning level/.test(therm)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  return null;
}
function machineNote(): string {
  const power = process.platform === 'darwin' ? execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }).split('\n')[0]!.trim() : 'n/a';
  return `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores; ${power}`;
}

describe(`${ID} budgets: a 1 MB rewrite under ${UNDER_MS} ms once at check, and no work at check or per frame for documents that name no program`, () => {
  it(`${ID} a 1 MB provider is rewritten and run once at check, never again for another revision, another document or any frame, and its rewrite takes under ${UNDER_MS} ms on a fit reference Mac (five fresh runs after a warm-up)`, (ctx) => {
    const big = oneMegabyteQuadProvider();
    expect(big.bytes.length, 'the provider is at least 1 MB').toBeGreaterThanOrEqual(ONE_MB);
    expect(big.bytes.length, 'the provider is within the subset\'s 4 MiB').toBeLessThanOrEqual(FOUR_MIB);
    const [checked] = onMac([checkCall(big)]);
    expect(checked!['ok'], `the 1 MB provider passes the subset check: ${show(checked)}`).toBe(true);

    const packDir = bigPack(temp(), big);
    const replies = runShow(deepShow(WITH_PROVIDER), providerScenario(packDir));
    expect(obj(replies[1], 'install_pack')['outcome'], `test/bigpack@1.0.0 installs: ${show(replies[1])}`).toBe('installed');
    presentedIn(replies[2], 'the first revision of document A');
    presentedIn(replies[4], 'the second revision of document A');
    presentedIn(replies[5], 'document B, naming the same provider');
    expect(show(obj(replies[replies.length - 1], 'provided')['provided']), 'the provider wrote its quad for document A at check').toMatch(/positions|indices/);
    expect(onceAtCheckFailures(replies, 'the sandbox build'), 'the 1 MB provider is rewritten once and run once, at check').toEqual([]);

    const twin = runShow(deepShow(WITH_PROVIDER), providerScenario(bigPack(temp(), big), PER_FRAME_TWIN));
    expect(onceAtCheckFailures(twin, `the planted ${PER_FRAME_TWIN}`).join('; '), 'the planted build that runs a program at every frame fails this check, naming the sandbox').toMatch(/sandbox runs rose/);

    const problem = fitReferenceMacProblem();
    const warmUp = rewritten(onMac([rewriteCall(big)])[0]!, 'the warm-up rewrite');
    console.log(`warm-up rewrite of ${big.bytes.length} bytes: ${warmUp.ms.toFixed(3)} ms; ${machineNote()}`);
    if (problem) ctx.skip(`INCONCLUSIVE (a reading, not a budget result): ${problem}`);
    const runs = [1, 2, 3, 4, 5].map((k) => {
      const r = rewritten(onMac([rewriteCall(big)])[0]!, `fresh rewrite ${k}`);
      expect(r.hash, `fresh rewrite ${k} gives the warm-up's bytes`).toBe(warmUp.hash);
      return r.ms;
    });
    settle(ctx, [judgeRuns(`${ID} rewriting a ${big.bytes.length}-byte provider at check (ms; ${machineNote()})`, runs, UNDER_MS)]);
  }, 3_600_000);

  it(`${ID} with the sandbox module in the build, a document that names no program does the work of a build without it, and of the merge base, at check and in every frame, and the sandbox module does nothing`, () => {
    const withSandbox = runShow(deepShow(WITH_SANDBOX), plainScenario());
    const withoutSandbox = runShow(deepShow(WITHOUT_SANDBOX), plainScenario());
    presentedIn(withSandbox[1], 'the plain document in the sandbox build');
    presentedIn(withoutSandbox[1], 'the plain document in the build without the sandbox module');
    expect(nodesAtCheck(withSandbox[PLAIN_EVAL], 'eval at 0 with sandbox'), 'the check evaluates the nodes the build without the sandbox module does').toEqual(nodesAtCheck(withoutSandbox[PLAIN_EVAL], 'eval at 0 without sandbox'));
    expect(nodesRanPerFrame(withSandbox[PLAIN_FRAMES], 'frames with sandbox'), 'each frame runs as many nodes as the build without the sandbox module').toEqual(nodesRanPerFrame(withoutSandbox[PLAIN_FRAMES], 'frames without sandbox'));
    expect(noSandboxWorkFailures(withSandbox, 'the sandbox build'), 'the sandbox module checks, links, rewrites and runs nothing for a document that names no program').toEqual([]);

    const base = mergeBase();
    if (sourceMatchesMergeBase(base)) {
      console.log(`the merge base ${base.slice(0, 12)} differs from this checkout only under tests/: its full build is the sandbox build above`);
    } else {
      const atBase = runShow(baseDeepShow().bin, scenario(temp(), arr(plainScenario()['calls'], 'calls').map((c) => obj(c, 'call')).filter((c) => c['call'] !== 'sandbox')));
      presentedIn(atBase[0], `the plain document on the merge base ${base.slice(0, 12)}`);
      expect(nodesAtCheck(withSandbox[PLAIN_EVAL], 'eval at 0 with sandbox'), `the check evaluates the merge base ${base.slice(0, 12)}'s nodes`).toEqual(nodesAtCheck(atBase[1], 'eval at 0 on the merge base'));
      expect(nodesRanPerFrame(withSandbox[PLAIN_FRAMES], 'frames with sandbox'), `each frame runs as many nodes as on the merge base ${base.slice(0, 12)}`).toEqual(nodesRanPerFrame(atBase[atBase.length - 1], 'frames on the merge base'));
    }

    const twin = runShow(deepShow(WITH_SANDBOX), plainScenario(PER_FRAME_TWIN));
    expect(noSandboxWorkFailures(twin, `the planted ${PER_FRAME_TWIN}`).join('; '), 'the planted build that runs a program at every frame fails this check, naming the sandbox').toMatch(/sandbox runs rose/);
  }, 7_200_000);
});
