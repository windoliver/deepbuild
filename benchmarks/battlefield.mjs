import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { p95 } from './canvas-judge.mjs';

const FRAMES = 120;
const HEIGHT_M = 3000;
const FOV_DEG = 40;

function drawn(bin, out, call) {
  const run = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw Error(`deep-gpu run exited ${run.status}: ${run.stderr.slice(-2000)}`);
  const answer = JSON.parse(run.stdout.trim().split('\n').at(-1));
  const reply = answer.replies?.[0];
  if (answer.ok !== true || reply?.code || reply?.frames?.length !== FRAMES) throw Error(`deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
  return reply.frames;
}

export async function battlefield({ root, release, runs }) {
  const { above, stage, writeBattle } = await import('../tests/acceptance/960/fixtures.ts');
  const { viewCall } = await import('../tests/acceptance/960/helpers.ts');
  const fingerprint = release('deep-gpu-layer', 'deep-gpu');
  const bin = join(process.env.CARGO_TARGET_DIR || join(root, 'target'), 'release', 'deep-gpu');
  const dir = mkdtempSync(join(tmpdir(), 'deep-battlefield-bench-'));
  try {
    const units = stage(dir, 'field');
    const doc = writeBattle(dir, 'battlefield', units, 'field', above(HEIGHT_M, FOV_DEG), true);
    const call = viewCall({ doc, assets: units.assets, frames: FRAMES, timings: true });
    const measured = runs(() => {
      const frames = drawn(bin, dir, call);
      return { battlefield_gpu_ms: p95(frames.map((f) => f.gpu_ms)), battlefield_cpu_ms: p95(frames.map((f) => f.cpu_ms)) };
    });
    console.log(JSON.stringify({ task: 'canvas-battlefield', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
