// Records fixtures/base-2d.json from the merge base's deep-physics:
//   node --experimental-strip-types tests/acceptance/4756/record.mjs <path to the merge base's deep-physics>
// Run once, on the merge base, before any implementation; the tests never write it.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answersOf, sha } from './answers.ts';

const here = dirname(fileURLToPath(import.meta.url));
const world = JSON.parse(readFileSync(join(here, 'fixtures', 'world-2d.json'), 'utf8'));
const STEPS = 480;
const call = { call: 'bake', world, steps: STEPS, read: Object.keys(world.bodies), checkpoints: true };
const run = spawnSync(process.argv[2], [], { input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
if (run.status !== 0) throw Error(`deep-physics exited ${run.status}: ${run.stderr}`);
const answers = answersOf(JSON.parse(run.stdout.split('\n')[0]), 'the merge base');
const out = { world_sha256: sha(world), recorded_on: `${process.platform}-${process.arch}`, answers };
writeFileSync(join(here, 'fixtures', 'base-2d.json'), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out.answers.kinds), out.answers.hit_tags, out.answers.steps);
