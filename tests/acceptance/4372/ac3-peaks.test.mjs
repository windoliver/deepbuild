import { join } from 'node:path';
import { describe, test } from 'node:test';
import { ID, REPO, built, granted, holdsLimit, measured } from './helpers.mjs';

const TIMEOUT = 8 * 3_600_000;

describe(`${ID[3]} #3903's fed instancer and #4305's 800-body bake peak under 200 MB resident`, () => {
  test(`${ID[3]} #4305: the 800-body drop baked for 1,200 steps as play bakes it, with its instancer arrays, peaks under 200 MB resident in each of five runs on the reference Mac`, () => {
    built(['--release', '-p', 'deep-play', '--example', 'play_bake']);
    const r = measured('drop');
    holdsLimit('#4305 play bake peak resident (MB)', { ...r.peak_mb, fingerprint: r.fingerprint }, 200);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} #3903: canvas-game-state's deep-gpu run, 30 frames of a 100,000-slot instancer a logic program feeds, peaks under 200 MB resident in each of five runs on the reference Mac`, () => {
    built(['--release', '-p', 'deep-show', '--bin', 'deep-show', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu']);
    const wat = join(REPO, 'tests', 'acceptance', '544', 'wat');
    const assembler = granted('build', ['cargo', 'build', '--locked', '--release', '--manifest-path', join(wat, 'Cargo.toml')], { env: { CARGO_TARGET_DIR: join(REPO, 'target', 'bench-538-wat') } });
    if (assembler.status !== 0) throw Error(`BLOCKED: #544's assembler did not build: ${assembler.stderr.slice(-2000)}`);
    const r = measured('fed-instancer');
    holdsLimit('#3903 fed instancer deep-gpu peak resident (MB)', { ...r.peak_mb, fingerprint: r.fingerprint }, 200);
  }, { timeout: TIMEOUT });
});
