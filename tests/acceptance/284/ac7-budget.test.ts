import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  AC, CROWD, CROWD_CAMERA, TIMEOUT, asFile, crowdAt, frameOf, inconclusive, isObject, judgeLimit, load, logicItem, median, none, num, poseWrite, posed, readAll,
  refusal, requireMetal, sceneDoc, storedAt, tableProgram, unposed, useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type File, type JsonObject, type Reading, type Table,
} from './helpers.ts';
import { BONES, WALK_ROWS, characterGlb, fk, matrixGap, walkPose } from './rig.ts';

const LIMIT_US = 100;
const FRAMES = 120;
const RUNS = 5;
const NUMBERS = CROWD.length * BONES.length * 4;
const everyStepTable = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: FRAMES + 10 }, (_, k) => CROWD.map((_, c) => (k + 7 * c) % WALK_ROWS)),
});

const numberName = (n: number): string => `n${String(n).padStart(4, '0')}`;
function driversOf(): { channels: JsonObject; drivers: JsonObject } {
  const channels: JsonObject = {};
  const drivers: JsonObject = {};
  CROWD.forEach((id, c) => BONES.forEach((b, i) => {
    channels[`rot_${id}_${b}`] = { target: `items/${id}#${b}/at/rot`, type: 'quat', blend: 'replace', keys: { k0: { t: '0s', value: [0, 0, 0, 1], interp: 'linear' } } };
    for (let k = 0; k < 4; k++) drivers[`d_${id}_${b}_${k}`] = { target: `items/${id}#${b}/at/rot/${k}`, expr: 'v', vars: { v: `drv.${numberName(4 * (c * BONES.length + i) + k)}` } };
  }));
  return { channels, drivers };
}

const cpuUs = (r: Reading, what: string): number[] => r.frames.filter((f) => f.frame >= 10).map((f) => {
  const s = f.raw['skinning'];
  return num(isObject(s) ? s['cpu_us'] : undefined, `${what}: frame ${f.frame}'s skinning.cpu_us (timings)`);
});
const perCharacter = (r: Reading, what: string): number => median(cpuUs(r, what)) / CROWD.length;

describe(`${AC[7]} eight 87-bone poses from one array within 0.1 ms of CPU a character, beside 2,784 drivers`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[7]} applying eight 87-bone poses from one array and evaluating their bones stays under 0.1 ms of CPU a character on the reference Mac, recorded beside the same poses through 2,784 drivers`, async () => {
    requireMetal();
    const out = dir();
    const table = everyStepTable();
    const program = tableProgram(table);
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const files: File[] = [rig, prog];
    const arrayDoc = writeDoc(out, sceneDoc({
      id: 'crowd-array-284', title: 'Eight characters posed from one array', fps: 60, span: '3s', rig: rig.sha, camera: CROWD_CAMERA,
      items: { crowd: logicItem(program, 60, poseWrite(CROWD.length * BONES.length)), ...Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', c * BONES.length, crowdAt(c))])) },
    }));
    const { channels, drivers } = driversOf();
    expect(Object.keys(drivers).length, 'the fixture: one driver per number, 2,784').toBe(2784);
    const driverDoc = writeDoc(out, sceneDoc({
      id: 'crowd-drivers-284', title: 'Eight characters posed through 2,784 drivers', fps: 60, span: '3s', rig: rig.sha, camera: CROWD_CAMERA, channels, drivers,
      items: {
        drv: logicItem(program, 60, Object.fromEntries(Array.from({ length: NUMBERS }, (_, n) => [numberName(n), { type: 'f64', count: 1 }]))),
        ...Object.fromEntries(CROWD.map((id, c) => [id, unposed(rig.sha, crowdAt(c))])),
      },
    }));

    const [arrayWarm, driverWarm] = readAll(gpu(), out, [arrayDoc, driverDoc].map((doc) => view3d({ doc, files, fps: 60, frames: 4, evaluate: worldPaths(CROWD) })));
    const same: string[] = [...refusal(arrayWarm!, 'the array'), ...refusal(driverWarm!, 'the drivers')];
    for (const [reading, what] of [[arrayWarm!, 'the array'], [driverWarm!, 'the drivers']] as const) {
      const f = frameOf(reading, 3, what);
      if (typeof f === 'string') { same.push(f); continue; }
      CROWD.forEach((id, c) => {
        const want = fk(storedAt(table, 3, c), crowdAt(c));
        const off = BONES.find((b) => !(matrixGap(worldOf(f, id, b), want.get(b)!) <= 1e-5));
        if (off) same.push(`${what}: ${id}#${off} at step 3 is not the stored pose`);
      });
    }
    none(same, 'the array and the drivers pose the same eight characters');

    const gate = await judgeLimit(LIMIT_US, Array.from({ length: RUNS }, () => 0), Array.from({ length: RUNS }, () => ({ start: load(), end: load() })));
    if (gate['status'] !== 'PASS') inconclusive(`the CPU budget can't be judged on this machine now (${model()}): ${String(gate['reason'])}`);
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let r = 0; r < RUNS; r++) {
      const start = load();
      const [reply] = readAll(gpu(), out, [view3d({ doc: arrayDoc, files, fps: 60, frames: FRAMES, timings: true })]);
      loads.push({ start, end: load() });
      none(refusal(reply!, `run ${r + 1}`), `run ${r + 1} of the array`);
      runs.push(perCharacter(reply!, `run ${r + 1}`));
    }
    const [viaDrivers] = readAll(gpu(), out, [view3d({ doc: driverDoc, files, fps: 60, frames: FRAMES, timings: true })]);
    none(refusal(viaDrivers!, 'the drivers'), 'the run through 2,784 drivers');
    const driversUs = perCharacter(viaDrivers!, 'the drivers');
    const verdict = await judgeLimit(LIMIT_US, runs, loads);
    const record = `${AC[7]} on ${model()}: poses from one array ${runs.map((x) => x.toFixed(2)).join(', ')} µs of CPU a character (median of frames 10 to ${FRAMES - 1} per run) against ${LIMIT_US} µs → ${String(verdict['status'])}; the same poses through 2,784 drivers ${driversUs.toFixed(2)} µs a character (a reading)`;
    console.log(record);
    expect(verdict['status'], `${record}: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    if (verdict['status'] !== 'PASS') inconclusive(`${record}: ${JSON.stringify(verdict)}`);
  }, 2 * TIMEOUT);
});

function model(): string {
  try { return execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'an unknown model'; }
}
