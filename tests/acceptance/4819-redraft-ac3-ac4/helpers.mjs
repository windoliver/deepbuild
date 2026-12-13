import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO, VIEW, callDeepGpu } from '../4819/helpers.mjs';
import { HALL_LOOK, hallDoc } from '../447/helpers.ts';

export const READ_OUTS = [
  {
    target: 'REFLECTION', file: 'crates/deep-scene3d-render/src/water.rs', read: 'reflection', scene: true,
    suites: [['166', 'mirror.test'], ['2691', 'half-size.test'], ['3034', 'ac3-mirror.test']],
  },
  { target: 'NORMAL', file: 'crates/deep-scene3d-render/src/water.rs', read: 'normal', scene: true, suites: [['968', 'channel.test']] },
  {
    target: 'SHAFTS', file: 'crates/deep-scene3d-render/src/shafts.rs', read: 'shafts', scene: true,
    suites: [['447', 'ac8-hall-shafts.test'], ['447', 'ac9-no-history.test']],
  },
  { target: 'LINEAR', file: 'crates/deep-scene3d-render/src/print.rs', read: 'linear', scene: false, suites: [['464', 'grain.test'], ['464', 'wear.test']] },
];

function formatOf(text, target) {
  return new RegExp(`\\b${target}\\b\\s*:\\s*[\\w:]*TextureFormat\\s*=\\s*[\\w:]*TextureFormat::(\\w+)`).exec(text)?.[1] ?? null;
}

export function widths(base) {
  return READ_OUTS.map((r) => {
    const before = formatOf(execFileSync('git', ['show', `${base}:${r.file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 }), r.target);
    let now = null;
    try { now = formatOf(readFileSync(join(REPO, r.file), 'utf8'), r.target); } catch {}
    assert.equal(before, 'Rgba32Float', `${r.file}'s ${r.target} reads four 32-bit floats on the merge base`);
    assert.ok(now === 'Rgba32Float' || now === 'Rgba16Float', `${r.file}'s ${r.target} is still named with a format, four 32-bit or four 16-bit floats: ${now}`);
    return { ...r, moved: now === 'Rgba16Float' };
  });
}

export function runOracleSuite(suite, file) {
  const report = join(mkdtempSync(join(tmpdir(), 'deep-4819-suite-')), 'report.json');
  const run = spawnSync(process.execPath, [
    'node_modules/vitest/vitest.mjs', 'run', '--root', `tests/acceptance/${suite}`, '--no-file-parallelism', '--testTimeout=600000',
    '--reporter=json', `--outputFile=${report}`, file,
  ], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 6 * 3_600_000,
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', NO_COLOR: '1' },
  });
  let result = null;
  try { result = JSON.parse(readFileSync(report, 'utf8')); } catch {}
  rmSync(join(report, '..'), { recursive: true, force: true });
  const tail = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.slice(-3000);
  return { status: run.status, result, inconclusive: /INCONCLUSIVE/.test(`${run.stdout}${run.stderr}`), tail };
}

export function waterHall(dir) {
  const water = { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0 };
  const doc = hallDoc({
    id: 'hall-water-4819',
    items: {
      'pool-water': { kind: 'material@1', params: { roughness: 0, water } },
      pool: { kind: 'plate@1', params: { grid: [128, 128], size: [8, 10] }, at: { pos: [0, 0.01, 0] }, material: 'pool-water' },
    },
  });
  doc.size = [...VIEW];
  const path = join(dir, 'hall-water.json');
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export function sceneDeviceBytes(bin, dir, reads) {
  const [reply] = callDeepGpu(bin, [{
    call: 'view3d', doc: waterHall(dir), look: HALL_LOOK, size: VIEW, frames: 1, fps: 30, capture: [0], timings: true,
    surface: { internal_scale: 1 }, targets: reads,
  }]);
  assert.equal(reply.code, undefined, `view3d draws the water hall: ${JSON.stringify(reply).slice(0, 1500)}`);
  const frame = (reply.frames ?? []).at(-1);
  for (const read of reads) assert.ok(frame?.[read], `the frame reads back its ${read} target, so the target was made: ${JSON.stringify(frame).slice(0, 1500)}`);
  assert.equal(typeof frame?.gpu_bytes, 'number', `the frame reads the device's bytes, never a missing read as 0: ${JSON.stringify(frame).slice(0, 1500)}`);
  return frame.gpu_bytes;
}
