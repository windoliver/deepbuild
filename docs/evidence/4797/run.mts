// #4797's readings on this Mac's own GPU: #1903's every-pass scene at two sizes the showpiece class admits, through the
// `envelope` call, 3 s runs and no first frame wait. Run from the checkout root:
//
//   cargo build --locked --release --bin deep-gpu
//   node docs/evidence/4797/run.mts target/release/deep-gpu
//
// It writes `readings.json` beside this file: each size's scene fixture, its device peak and the check's estimate.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { instancedTwinDoc, separateItemsDoc } from '../../../tests/acceptance/1903/helpers.ts';

const here = dirname(fileURLToPath(import.meta.url));
const bin = process.argv[2] ?? 'target/release/deep-gpu';
const evidence = JSON.parse(readFileSync(join(here, '../1903/envelope.json'), 'utf8'));
const look = JSON.parse(readFileSync(join(here, '../../../tests/acceptance/1903/fixtures/look.json'), 'utf8'));

const readings = [[2560, 1600], [1280, 800]].map((pixels) => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4797-evidence-'));
  const write = (name: string, doc: unknown): string => {
    const path = join(dir, `${name}.json`);
    writeFileSync(path, JSON.stringify(doc));
    return path;
  };
  const call = {
    call: 'envelope', look, writer: 'agent:alpha', store: join(dir, 'store'),
    scene: write('every-pass', { ...evidence.scene, size: pixels }),
    separate_items: { doc: write('separate-items', separateItemsDoc()), instanced: write('separate-items-instanced', instancedTwinDoc()) },
    render: { seconds: 3, pixels }, first_frame_wait: false,
  };
  const run = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out: dir, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw new Error(`deep-gpu exited ${run.status}: ${run.stderr.slice(-2000)}`);
  const reply = JSON.parse(run.stdout.split('\n')[0]!).replies[0];
  const scene = reply.fixtures.find((f: { fixture: string }) => f.fixture === 'scene');
  return { pixels, gpu_memory: scene.gpu_memory };
});
writeFileSync(join(here, 'readings.json'), `${JSON.stringify(readings, null, 2)}\n`);
console.log(JSON.stringify(readings));
