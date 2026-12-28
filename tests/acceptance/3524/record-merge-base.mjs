import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { forestAndCrowdFrames, git, gpuBinary, referenceMac, underLease } from './drive.mjs';

const [target] = process.argv.slice(2);
if (!target) {
  console.error('usage: DEEP_BIN_DIR=<the merge base\'s debug build> node tests/acceptance/3524/record-merge-base.mjs <file to write>, in a checkout of the merge base');
  process.exit(2);
}
const changed = git('status', '--porcelain', '--untracked-files=no', '--', 'crates', 'vendor', 'Cargo.toml', 'Cargo.lock');
if (changed.status !== 0 || changed.out !== '') {
  console.error(`BLOCKED: this checkout's program differs from its commit, so its frames are no commit's: ${changed.out.split('\n').slice(0, 5).join('; ')}`);
  process.exit(1);
}
const { model, chip, memoryBytes, macosBuild } = await referenceMac('a pixel hash');
const bin = gpuBinary();
const frames = await underLease('the merge base\'s frames', () => forestAndCrowdFrames(bin, 'the merge base\'s build'));
const recording = {
  commit: git('rev-parse', 'HEAD').out,
  binary: { name: 'deep-gpu', sha256: createHash('sha256').update(readFileSync(bin)).digest('hex') },
  machine: { model, chip, memoryBytes, macosBuild },
  command: 'DEEP_BIN_DIR=<the merge base\'s debug build> node tests/acceptance/3524/record-merge-base.mjs <file to write>',
  forest: { frames: frames.forest },
  crowd: { frames: frames.crowd },
};
writeFileSync(resolve(target), `${JSON.stringify(recording, null, 1)}\n`);
console.log(`${target}: ${frames.forest.length} frames of the forest and ${frames.crowd.length} of the crowd at ${recording.commit.slice(0, 9)}`);
