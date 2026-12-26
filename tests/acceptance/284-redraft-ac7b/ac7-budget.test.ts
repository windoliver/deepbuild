import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CROWD, CROWD_CAMERA, REPO, asFile, crowdAt, frameOf, inconclusive, logicItem, none, posed, readAll, refusal, requireMetal, sceneDoc, storedAt, tableProgram,
  tilde, unposed, useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type File, type JsonObject, type Reading, type Table,
} from '../284/helpers.ts';
import { BONES, WALK_ROWS, characterGlb, fk, matrixGap, walkPose } from '../284/rig.ts';

const ID = 'AC7 #284.1a8c5511';
const LIMIT_US = 100;
const FRAMES = 130;
const SETTLED = 10;
const CHECKED = 4;
const RUNS = 5;
const TIMEOUT = 7_200_000;

interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): JsonObject;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

const walkingCrowd = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: FRAMES }, (_, k) => CROWD.map((_, c) => (k + 7 * c) % WALK_ROWS)),
});

const element = (c: number, b: number, k: number): string => `crowd.flat[${4 * (c * BONES.length + b) + k}]`;
const EULER = [
  'deg(atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)))',
  'deg(asin(clamp(2 * (w * y - z * x), -1, 1)))',
  'deg(atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)))',
];
const DRIVERS = CROWD.length * BONES.length * EULER.length;
const boneDrivers = (): JsonObject => Object.fromEntries(CROWD.flatMap((id, c) => BONES.flatMap((bone, b) => EULER.map((expr, k) => [
  `${id}_${bone}_${k}`, { target: `items/${id}#${bone}/at/rot/${k}`, expr, vars: { x: element(c, b, 0), y: element(c, b, 1), z: element(c, b, 2), w: element(c, b, 3) } },
]))));

interface Fixture { table: Table; files: File[]; pose: string; drivers: string }
function fixture(out: string): Fixture {
  const table = walkingCrowd();
  const program = tableProgram(table);
  const rig = asFile(out, characterGlb());
  const prog = asFile(out, program.bytes);
  const scene = { fps: 60, span: '3s', rig: rig.sha, camera: CROWD_CAMERA };
  const pose = writeDoc(out, sceneDoc({
    ...scene, id: 'crowd-pose-284', title: 'Eight characters posed from one array of 8 × 87 quats',
    items: { crowd: logicItem(program, 60, { pose: { type: 'quat', count: CROWD.length * BONES.length } }), ...Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', c * BONES.length, crowdAt(c))])) },
  }));
  const drivers = writeDoc(out, sceneDoc({
    ...scene, id: 'crowd-drivers-284', title: 'The same eight characters posed through drivers reading the same numbers',
    items: { crowd: logicItem(program, 60, { flat: { type: 'f64', count: 4 * CROWD.length * BONES.length } }), ...Object.fromEntries(CROWD.map((id, c) => [id, unposed(rig.sha, crowdAt(c))])) },
    drivers: boneDrivers(),
  }));
  return { table, files: [rig, prog], pose, drivers };
}

function sliceFailures(r: Reading, t: Table, what: string): string[] {
  const out = refusal(r, what);
  if (r.refused) return out;
  for (let k = 0; k < CHECKED; k++) {
    const f = frameOf(r, k, what);
    if (typeof f === 'string') { out.push(f); continue; }
    CROWD.forEach((id, c) => {
      const want = fk(storedAt(t, k, c), crowdAt(c));
      for (const b of BONES) {
        const gap = matrixGap(worldOf(f, id, b), want.get(b)!);
        if (!(gap <= 1e-5)) out.push(`${what}: ${id}#${b} at step ${k} is ${gap === Infinity ? 'not 16 numbers' : `${gap.toExponential(2)} off`} the forward kinematics of its slice`);
      }
    });
  }
  return out;
}

function microsPerCharacter(r: Reading, what: string): number {
  expect(r.refused, `${what} was drawn, not refused: ${tilde(JSON.stringify(r.refused)).slice(0, 800)}`).toBeNull();
  expect(r.frames.length, `${what}: ${FRAMES} frames`).toBe(FRAMES);
  const each = r.frames.filter((f) => f.frame >= SETTLED).map((f) => {
    const skinning = f.raw['skinning'];
    const us = skinning !== null && typeof skinning === 'object' && !Array.isArray(skinning) ? skinning['cpu_us'] : undefined;
    expect(typeof us === 'number' && Number.isFinite(us) && us > 0, `${what}: frame ${f.frame} reports the CPU it spent posing and evaluating the bones (skinning.cpu_us): ${JSON.stringify(skinning)}`).toBe(true);
    return (us as number) / CROWD.length;
  }).sort((a, b) => a - b);
  return each[Math.floor((each.length - 1) / 2)]!;
}

describe(`${ID} the CPU budget of eight 87-bone poses from one array, beside the same poses through drivers`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${ID} on the reference Mac, applying eight 87-bone poses from one array and evaluating their bones stays under 0.1 ms of CPU a character, recorded beside the same poses applied through drivers, one for each number of each bone's rotation, as a reading`, async () => {
    requireMetal();
    const out = dir();
    const f = fixture(out);
    const checked = (doc: string): JsonObject => view3d({ doc, files: f.files, fps: 60, frames: CHECKED, evaluate: worldPaths(CROWD) });
    const [drivers, pose] = readAll(gpu(), out, [checked(f.drivers), checked(f.pose)]);
    none([...sliceFailures(drivers!, f.table, `the ${DRIVERS} drivers`), ...sliceFailures(pose!, f.table, 'the pose array')], 'each character draws its own slice of the one array, through the pose array and through the drivers');

    const timed = (doc: string, what: string): number => microsPerCharacter(readAll(gpu(), out, [view3d({ doc, files: f.files, fps: 60, frames: FRAMES, timings: true })])[0]!, what);
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const runs: number[] = [];
    const reading: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let n = 1; n <= RUNS; n++) {
      const start = loadavg()[0]!;
      const mark = bench.idleMark();
      runs.push(timed(f.pose, `run ${n}, the pose array`));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
      reading.push(timed(f.drivers, `run ${n}, the ${DRIVERS} drivers`));
    }
    const machine = bench.fingerprint();
    const v = bench.judgeLimit({ limit: LIMIT_US, runs, fingerprint: machine, loads, idle });
    const us = (xs: number[]): string => xs.map((x) => x.toFixed(2)).join(', ');
    const record = tilde(`${ID} on ${String(machine['model'])}: eight 87-bone poses from one array, the median µs of CPU a character a frame over frames ${SETTLED} to ${FRAMES - 1} of each run: ${us(runs)}, against ${LIMIT_US} µs: ${v.status}${v.reason ? ` (${v.reason})` : ''}; the same poses through ${DRIVERS} drivers, a reading: ${us(reading)} µs a character; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start.toFixed(1)} to ${l.end.toFixed(1)}`).join(', ')}`);
    console.log(record);
    if (v.status === 'FAIL') expect.fail(`FAIL: ${record}`);
    if (v.status !== 'PASS') inconclusive(record);
  }, TIMEOUT);
});
