import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { p95 } from './canvas-judge.mjs';
import { runRelease } from './draw-finish.mjs';

const PASS = 'effects.particles';

function answered(root, line) {
  const answer = runRelease(root, line);
  if (answer.ok !== true || answer.replies?.some((reply) => reply.code)) throw Error(`deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
  return answer.replies;
}

export async function particleLanding({ root, release, runs }) {
  const { ARENA, arenaDoc, view3dCall } = await import('../tests/acceptance/267/helpers.ts');
  const fingerprint = release('deep-gpu-layer', 'deep-gpu');
  const dir = mkdtempSync(join(tmpdir(), 'deep-particle-landing-bench-'));
  try {
    const doc = join(dir, 'arena.json');
    writeFileSync(doc, JSON.stringify(arenaDoc()));
    const measured = runs(() => {
      const [checked, drawn] = answered(root, {
        out: dir,
        calls: [
          { call: 'particles', doc },
          view3dCall({ doc, fps: ARENA.fps, from: ARENA.from, frames: ARENA.frames, timings: true, particles: ['paint'], particle_cull: 'none' }),
        ],
      });
      if (checked.outcome !== 'checked' || drawn.frames?.length !== ARENA.frames) throw Error(`deep-gpu answered ${JSON.stringify([checked, drawn]).slice(0, 1500)}`);
      return {
        landing_operator_ms: p95(drawn.frames.map((frame) => frame.passes_ms[PASS])),
        landing_storage_bytes: checked.estimate.storage_bytes,
        map_bytes: checked.estimate.items.paint.map_bytes,
      };
    });
    console.log(JSON.stringify({ task: 'canvas-particle-landing', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
