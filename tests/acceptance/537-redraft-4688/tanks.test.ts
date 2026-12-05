import { createRequire, syncBuiltinESMExports } from 'node:module';
import { expect, test } from 'vitest';
import {
  ID, LIMIT_MS, LOOK, PLANT, UNDRAWABLE, benchmark, elementProblems, elementsPath, fleetItems, fleetProgram, frameAt, framesOf, put, runGpu,
  sceneDoc, scratch, shown, tankGltf, tipPath, tipProblems, unfit, unitName, uploadsOf, useGpu, writeJson,
  type Fleet, type Frame, type JsonObject, type Load,
} from './helpers.ts';

const gpuBin = useGpu();
const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };

const TANKS: Fleet = { instancer: 'tanks', logic: 'brain', n: 1000, cols: 40, spacing: 4, freeze: 59, one: 123, turnAt: 70, world: [2, 0, -3] };
const ARMY: Fleet = { instancer: 'army', logic: 'drill', n: 2000, cols: 50, spacing: 4, freeze: 1_000_000, one: 2000, turnAt: 1_000_000_000, world: [0, 0, 0] };
const SAMPLED = Array.from({ length: 20 }, (_, j) => 4 * j);
const PLAY_FRAMES = 80;
const MOVING = 30;
const STILL = [...Array.from({ length: 9 }, (_, j) => 61 + j), ...Array.from({ length: 9 }, (_, j) => 71 + j)];
const SMALL: [number, number] = [320, 180];
const HD: [number, number] = [1920, 1080];
const TIMED_FRAMES = 30;
const RUNS = 5;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const slots = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

test(`AC4 #537.3f91633c in 1,000 tanks whose logic writes turret yaw and barrel pitch every barrel tip lies within 1e-4 m of an f64 reference at 20 sampled steps played and seeked, a step that turns one turret uploads one slot, a planted pose in world space fails naming the unit, and 2,000 units of 3 parts stay within the showpiece class's 10 ms of GPU at 1080p`, async (ctx) => {
  const gpu = gpuBin();
  const { dir, done } = scratch();
  try {
    const gltf = put(dir, tankGltf(), 'gltf');
    const brain = put(dir, fleetProgram(TANKS), 'wasm');
    const drill = put(dir, fleetProgram(ARMY), 'wasm');
    const assets: JsonObject = { [gltf.sha]: gltf.path, [brain.sha]: brain.path, [drill.sha]: drill.path };
    const drawable = (reply: JsonObject, what: string): void => {
      if (UNDRAWABLE.includes(String(reply['code']))) ctx.skip(`INCONCLUSIVE: view3d can't draw ${what} on this machine: ${shown(reply)}`);
    };

    const tanksDoc = writeJson(dir, 'tanks', sceneDoc('tanks-537', SMALL, '2s', { position: [0, 150, 110], target: [0, 0, 0] }, fleetItems(TANKS, brain.sha, gltf.sha), [180, 120]));
    const tanks = (extra: JsonObject): JsonObject => ({ call: 'view3d', doc: tanksDoc, look: LOOK, size: SMALL, fps: 60, assets, ...extra });
    const last = SAMPLED[SAMPLED.length - 1]!;
    const seeks = SAMPLED.slice(1).reverse().map((s, j, all) => ({ after: s, to: all[j + 1] ?? 0 }));
    const seekCall = tanks({ from: last, frames: SAMPLED.length, seeks, evaluate: [tipPath(TANKS), elementsPath(TANKS)] });
    const [play, seek] = runGpu(gpu, dir, [tanks({ from: 0, frames: PLAY_FRAMES, counts: true, evaluate: [tipPath(TANKS)] }), seekCall]);
    drawable(play!, 'the tanks');
    const played = framesOf(play!, 'played');
    const seeked = framesOf(seek!, 'seeked');
    expect(seeked.map((f) => f.frame), 'the seeked call reached each sampled step by a seek, last to first').toEqual([...SAMPLED].reverse());

    const problems: string[] = [];
    for (const s of SAMPLED) {
      problems.push(...tipProblems(TANKS, frameAt(played, s, 'played'), 'played'));
      const f = frameAt(seeked, s, 'seeked');
      problems.push(...tipProblems(TANKS, f, 'seeked'), ...elementProblems(TANKS, f, 'seeked'));
    }
    const uploads = (n: number): number[] | null => uploadsOf(frameAt(played, n, 'played'), TANKS.instancer);
    if (!same(uploads(MOVING), slots(TANKS.n))) problems.push(`played frame ${MOVING}, a step that turns every turret, uploads ${shown(uploads(MOVING))}, not each of the ${TANKS.n} slots`);
    if (!same(uploads(TANKS.turnAt), [TANKS.one]))
      problems.push(`played frame ${TANKS.turnAt}, the step that turns ${unitName(TANKS, TANKS.one)}'s turret alone, uploads slots ${shown(uploads(TANKS.turnAt))}, not slot ${TANKS.one} alone`);
    for (const n of STILL) if (!same(uploads(n), [])) problems.push(`played frame ${n}, a step that turns no turret, uploads slots ${shown(uploads(n))}`);

    const [plantedReply] = runGpu(gpu, dir, [seekCall], PLANT);
    const plantedFrames = framesOf(plantedReply!, `the ${PLANT} run`);
    const caught = SAMPLED.flatMap((s) => tipProblems(TANKS, frameAt(plantedFrames, s, `the ${PLANT} run`), `under ${PLANT}`));

    const armyDoc = writeJson(dir, 'army', sceneDoc('army-537', HD, '1s', { position: [0, 170, 150], target: [0, 0, 0] }, fleetItems(ARMY, drill.sha, gltf.sha), [220, 180]));
    const army = (extra: JsonObject): JsonObject => ({ call: 'view3d', doc: armyDoc, look: LOOK, size: HD, fps: 60, from: 0, assets, ...extra });
    const [check] = runGpu(gpu, dir, [army({ frames: 3, counts: true, evaluate: [tipPath(ARMY), elementsPath(ARMY)] })]);
    drawable(check!, 'the army');
    const checked = framesOf(check!, 'the army at 1080p');
    for (const n of [0, 1, 2]) {
      const f = frameAt(checked, n, 'the army at 1080p');
      problems.push(...tipProblems(ARMY, f, 'the army at 1080p'), ...elementProblems(ARMY, f, 'the army at 1080p'));
      const up = uploadsOf(f, ARMY.instancer);
      if (n > 0 && !same(up, slots(ARMY.n))) problems.push(`the army's frame ${n}, a step that turns all ${ARMY.n} turrets, uploads ${shown(up)}, not every slot`);
    }

    expect(problems, `${problems.length} problems:\n${problems.slice(0, 25).join('\n')}`).toEqual([]);
    expect(caught.length, `under ${PLANT} every barrel tip still lies within 1e-4 m of the reference, so the check names no unit`).toBeGreaterThan(0);
    expect(caught[0], `the planted pose's failure names the unit: ${caught[0]}`).toMatch(new RegExp(`\\b${TANKS.instancer}#\\d+\\.1\\b`));
    console.log(`${ID} under ${PLANT}: ${caught.length} tips off the reference, first: ${caught[0]}`);

    const bench = await benchmark();
    const loadavg = os.loadavg;
    const planted = os.cpus().length + 7.25;
    os.loadavg = () => [planted, planted, planted];
    syncBuiltinESMExports();
    try {
      const before = unfit(bench.fingerprint(), bench.references);
      if (before.length > 0) ctx.skip(`INCONCLUSIVE: not a fit reference Mac, so the GPU time isn't judged: ${before.join('; ')}`);
      const timed = army({ frames: TIMED_FRAMES, timings: true });
      const one = (): { ms: number; idle: number | null; load: Load } => {
        const start = os.loadavg()[0]!;
        const mark = bench.idleMark();
        const [reply] = runGpu(gpu, dir, [timed]);
        const idle = bench.idleSince(mark);
        const end = os.loadavg()[0]!;
        drawable(reply!, 'the timed army');
        const frames: Frame[] = framesOf(reply!, 'the timed army').filter((f) => f.frame >= 1);
        const ms = frames.map((f) => f.raw['gpu_ms']);
        if (frames.length !== TIMED_FRAMES - 1 || !ms.every((x) => typeof x === 'number' && Number.isFinite(x)))
          throw new Error(`BLOCKED: the timed army's frames 1 to ${TIMED_FRAMES - 1} carry no GPU time each: ${shown(ms)}`);
        return { ms: Math.max(...(ms as number[])), idle, load: { start, end } };
      };
      one();
      const read = Array.from({ length: RUNS }, one);
      const runs = read.map((r) => r.ms);
      const idle = read.map((r) => r.idle);
      const loads = read.map((r) => r.load);
      const machine = bench.fingerprint();
      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const line = `${ID} 2,000 tanks at 1080p, the most GPU time of frames 1 to ${TIMED_FRAMES - 1} a run: ${verdict.status} ${runs.map((r) => r.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms; idle ${shown(idle)} thousandths of a core; planted loads ${shown(loads)}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(line);
      if (verdict.status === 'BLOCKED') throw new Error(`BLOCKED: ${line}`);
      expect(verdict.status, `FAIL: ${line}`).not.toBe('FAIL');
      if (verdict.status === 'INCONCLUSIVE') {
        const why = [...unfit(machine, bench.references), ...idle.flatMap((v, k) => (v === null || v < 1000 ? [`run ${k + 1} left ${shown(v)} thousandths of a core idle`] : []))];
        if (why.length === 0) expect.fail(`the judge read INCONCLUSIVE on a fit reference Mac whose every run left a core or more idle, so it read the planted load: ${line}`);
        ctx.skip(`INCONCLUSIVE: ${why.join('; ')}: ${line}`);
      }
      expect(verdict.status, line).toBe('PASS');
    } finally {
      os.loadavg = loadavg;
      syncBuiltinESMExports();
    }
  } finally {
    done();
  }
}, 1_080_000); // deadline: the untimed calls, the warm-up and five timed runs, inside the lane's 20-minute cap
