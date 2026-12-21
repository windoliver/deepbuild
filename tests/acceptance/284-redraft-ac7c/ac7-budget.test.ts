import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WAIT_MINUTES, cleanEnv } from '../526/gpu/helpers.ts';
import {
  CROWD, CROWD_CAMERA, REPO, TIMEOUT, asFile, blocked, crowdAt, frameOf, inconclusive, logicItem, none, posed, readAll, refusal, requireMetal, sceneDoc, storedAt,
  tableProgram, tilde, unposed, useBin, useDir, view3d, worldOf, worldPaths, writeDoc, writeJson, type File, type JsonObject, type Reading, type Table,
} from '../284/helpers.ts';
import { BONES, WALK_ROWS, characterGlb, fk, matrixGap, walkPose } from '../284/rig.ts';

const AC7 = 'AC7 #284.1a8c5511';
const FPS = 60;
const TIMED_FRAMES = 130;
const CHECKED_FRAMES = 4;
const LIMIT_US = 100;
const NUMBERS = CROWD.length * BONES.length * 4;
const EULER_DEGREES = [
  'deg(atan2(2*(y*z + x*w), 1 - 2*(x*x + y*y)))',
  'deg(asin(clamp(2*(y*w - x*z), -1, 1)))',
  'deg(atan2(2*(x*y + z*w), 1 - 2*(y*y + z*z)))',
];
const MEASURE = join(REPO, 'tests', 'acceptance', '284-redraft-ac7c', 'measure.ts');

const walkingCrowd = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: TIMED_FRAMES }, (_, k) => CROWD.map((_, c) => (k + 7 * c) % WALK_ROWS)),
});

const quatElements = (c: number, b: number): JsonObject => {
  const at = 4 * (BONES.length * c + b);
  return { x: `crowd.pose[${at}]`, y: `crowd.pose[${at + 1}]`, z: `crowd.pose[${at + 2}]`, w: `crowd.pose[${at + 3}]` };
};
const driversOfTheArray = (): JsonObject => Object.fromEntries(CROWD.flatMap((id, c) => BONES.flatMap((bone, b) =>
  EULER_DEGREES.map((expr, k) => [`${id}_${bone}_${k}`, { target: `items/${id}#${bone}/at/rot/${k}`, expr, vars: quatElements(c, b) }]))));

interface Docs { pose: string; drivers: string; files: File[]; driverCount: number }
function crowdDocs(out: string, table: Table): Docs {
  const program = tableProgram(table);
  const rig = asFile(out, characterGlb());
  const files = [rig, asFile(out, program.bytes)];
  const scene = { fps: FPS, span: '4s', rig: rig.sha, camera: CROWD_CAMERA, programs: [program] };
  const pose = writeDoc(out, sceneDoc({
    ...scene, id: 'crowd-pose-284-ac7', title: 'Eight characters posed from one array',
    items: { crowd: logicItem(program, FPS, { pose: { type: 'quat', count: CROWD.length * BONES.length } }), ...Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', c * BONES.length, crowdAt(c))])) },
  }));
  const drivers = driversOfTheArray();
  const driven = writeDoc(out, sceneDoc({
    ...scene, id: 'crowd-drivers-284-ac7', title: 'The same eight characters posed through drivers',
    items: { crowd: logicItem(program, FPS, { pose: { type: 'f64', count: NUMBERS } }), ...Object.fromEntries(CROWD.map((id, c) => [id, unposed(rig.sha, crowdAt(c))])) },
    drivers,
  }));
  return { pose, drivers: driven, files, driverCount: Object.keys(drivers).length };
}

function storedPoseFailures(r: Reading, table: Table, what: string): string[] {
  const out = refusal(r, what);
  if (out.length) return out;
  for (let k = 0; k < CHECKED_FRAMES; k++) {
    const f = frameOf(r, k, what);
    if (typeof f === 'string') { out.push(f); continue; }
    CROWD.forEach((id, c) => {
      const want = fk(storedAt(table, k, c), crowdAt(c));
      const off = BONES.filter((b) => !(matrixGap(worldOf(f, id, b), want.get(b)!) <= 1e-5));
      if (off.length) out.push(`${what}: at step ${k}, ${off.length} of ${id}'s ${BONES.length} bones are more than 1e-5 off the forward kinematics of its slice, first ${id}#${off[0]}`);
    });
  }
  return out;
}

interface Readings { pose: (number | string)[]; drivers: (number | string)[]; idle: (number | null)[]; loads: { start: number; end: number }[]; fingerprint: unknown }
const shownUs = (runs: (number | string)[]): string => runs.map((x) => (typeof x === 'number' ? x.toFixed(2) : x)).join(', ');

describe(`${AC7} eight 87-bone poses from one array, timed beside the same poses through drivers`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC7} on the reference Mac, applying eight 87-bone poses from one array and evaluating their bones takes under 0.1 ms of CPU a character, with the same poses applied through drivers recorded beside it as a reading`, async () => {
    requireMetal();
    const out = dir();
    const table = walkingCrowd();
    const docs = crowdDocs(out, table);
    const checked = (doc: string): JsonObject => view3d({ doc, files: docs.files, fps: FPS, frames: CHECKED_FRAMES, evaluate: worldPaths(CROWD), capture: [] });
    const [pose, drivers] = readAll(gpu(), out, [checked(docs.pose), checked(docs.drivers)]);
    const driversWhat = `the drivers' document (${docs.driverCount} drivers reading the array's ${NUMBERS} numbers)`;
    const driverFailures = storedPoseFailures(drivers!, table, driversWhat);
    const driversSaid = driverFailures.length ? `${driverFailures.length} failures, first: ${driverFailures.slice(0, 3).join('; ')}` : 'drew the stored poses';
    none(storedPoseFailures(pose!, table, 'the pose document'), `the pose document draws the poses the array stores (beside it, ${driversWhat} ${driversSaid})`);
    if (driverFailures.length) blocked(`${driversWhat} doesn't draw the poses the array stores, so no reading of the same poses through drivers can be recorded beside the pose path's: ${tilde(driverFailures.slice(0, 8).join('; '))}`);

    const timed = (doc: string): JsonObject => view3d({ doc, files: docs.files, fps: FPS, frames: TIMED_FRAMES, timings: true, capture: [] });
    const input = writeJson(out, 'measure', { gpu: gpu(), out, characters: CROWD.length, pose: timed(docs.pose), drivers: timed(docs.drivers) });
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, MEASURE, input], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv() });
    if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so nothing was timed`);
    const last = (r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
    expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tilde(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000)}`).toBe(true);
    const readings = JSON.parse(last!) as Readings;
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => JsonObject };
    const verdict = bench.judgeLimit({ limit: LIMIT_US, runs: readings.pose, fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle });
    const said = tilde(`posed from one array: ${shownUs(readings.pose)} µs of CPU a character, ${String(verdict['status'])} against ${LIMIT_US} µs${verdict['reason'] ? ` (${String(verdict['reason'])})` : ''}; beside it, ${driversWhat}: ${shownUs(readings.drivers)} µs of CPU a character, a reading; idle cores by run ${JSON.stringify(readings.idle)}; load by run ${JSON.stringify(readings.loads)}`);
    console.log(`#284 AC7: ${said}`);
    expect(readings.pose.every((x) => typeof x === 'number'), `every timed run of the pose document reports its frames' skinning.cpu_us: ${said}`).toBe(true);
    expect(readings.drivers.every((x) => typeof x === 'number'), `every timed run of the drivers' document reports its frames' skinning.cpu_us, the reading recorded beside: ${said}`).toBe(true);
    if (verdict['status'] === 'FAIL') expect.fail(`FAIL: ${said}`);
    if (verdict['status'] !== 'PASS') inconclusive(said);
  }, TIMEOUT);
});
