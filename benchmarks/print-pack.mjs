import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FIXTURE = 'tests/acceptance/152/fixtures/scene.json';
const SIZE = [1920, 1080];
const WARM_FRAMES = 30;
const TIMED_FRAMES = 300;

export function printPack({ root, release, once, runs }) {
  release('deep-show', 'deep-show');
  const fingerprint = release('deep-gpu-layer', 'deep-gpu');
  const pack = join(root, 'packs', 'print-1.0.0');
  const looks = Object.keys(JSON.parse(readFileSync(join(pack, 'pack.json'), 'utf8')).looks);
  const scene = JSON.parse(readFileSync(join(root, FIXTURE), 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'deep-canvas-bench-'));
  try {
    const deep = join(dir, 'scene-3d.json');
    writeFileSync(deep, JSON.stringify(scene['3d']));
    const played = { packs: [{ id: 'deepbuild/print', dir: pack }], fps: 30, frames: WARM_FRAMES + TIMED_FRAMES };
    const calls = looks.flatMap((look) => [
      { call: 'film2d', doc: scene['2d'], look, ...played },
      { call: 'view3d', doc: deep, look, size: SIZE, timings: true, states: scene.states, ...played },
    ]);
    const timed = (reply) => ({ fixture: FIXTURE, size: SIZE, frames: reply.frames.slice(WARM_FRAMES).map(({ gpu_ms, cpu_ms }) => ({ gpu_ms, cpu_ms })) });
    const measured = runs(() => {
      const installed = once('deep-show', ['run'], { evidence: mkdtempSync(join(dir, 'e-')), packs: [], calls: [{ call: 'install_pack', id: 'deepbuild/print', dir: pack }] });
      const check = installed.replies?.[0];
      if (installed.ok !== true || check?.outcome !== 'installed') throw Error(`deep-show answered ${JSON.stringify(installed).slice(0, 1500)}`);
      const answer = once('deep-gpu', ['run'], { out: dir, calls });
      if (answer.ok !== true || answer.replies.length !== calls.length || answer.replies.some((r) => !Array.isArray(r.frames))) throw Error(`deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
      return {
        pack_check_ms: check.check_ms,
        looks: Object.fromEntries(looks.map((look, i) => [look, { '2d': timed(answer.replies[2 * i]), '3d': timed(answer.replies[2 * i + 1]) }])),
      };
    });
    console.log(JSON.stringify({ task: 'canvas-print', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
