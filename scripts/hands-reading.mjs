#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const LEAST = 0.95;
const clip = process.argv[2];
if (!clip) {
  console.log('usage: node scripts/hands-reading.mjs <clip>');
  process.exit(2);
}
const BUILD = 'cargo build --locked -p deep-show --bin deep-show --features camera-clip';
const show = join(process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target'), 'debug', 'deep-show');
if (!existsSync(show)) {
  console.log(`BLOCKED ${clip}: deep-show is not built (${BUILD})`);
  process.exit(3);
}
const run = spawnSync(show, ['hands', resolve(clip)], { encoding: 'utf8', maxBuffer: 1 << 30 });
const reply = (() => {
  try {
    return JSON.parse(run.stdout.trim().split('\n').pop() ?? '');
  } catch {
    return null;
  }
})();
if (reply?.code === 'backend_missing') {
  console.log(`BLOCKED ${clip}: the deep-show build holds no camera.clip (${BUILD})`);
  process.exit(3);
}
if (!reply || typeof reply.frames !== 'number') {
  console.log(`FAIL ${clip}: hands@1's backend read nothing through camera.clip: ${reply?.why ?? run.stderr.slice(-1000)}`);
  process.exit(1);
}
const share = reply.frames ? reply.one_hand / reply.frames : 0;
const verdict = reply.frames && share >= LEAST ? 'PASS' : 'FAIL';
console.log(`${verdict} ${clip}: one hand with 21 points in ${share} of ${reply.frames} frames, read by hands@1's backend through camera.clip`);
process.exit(verdict === 'PASS' ? 0 : 1);
