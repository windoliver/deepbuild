import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { knownText } from '../../../scripts/known-lists.mjs';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const THREE = [
  { file: 'crates/deep-canvas-motion/src/rows.rs', item: 'LATEST_SHOWN' },
  { file: 'crates/deep-canvas-physics/src/lib.rs', item: 'PLANTED_NOW' },
  { file: 'crates/deep-canvas-physics/src/plot.rs', item: 'FRAMES_DRAWN' },
];

export function runCanvasLint(): { lines: string[] } {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'canvas-lint.mjs')], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { lines: `${run.stdout}${run.stderr}`.split('\n').filter(Boolean) };
}

export const acceptedText = (): string => readFileSync(join(REPO, 'lint', 'canvas', 'accepted.json'), 'utf8');

export const knownFailuresText = (): string => knownText(join(REPO, 'scripts', 'known-failures.json'));

export const namesOfThreeIn = (text: string): string[] => THREE.flatMap(({ file, item }) => [file, item]).filter((name) => text.includes(name));
