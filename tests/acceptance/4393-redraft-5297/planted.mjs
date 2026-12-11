import { join, relative } from 'node:path';
import { REPO, granted, tail, targetDir } from '../4393/helpers.mjs';
import { STAGES } from '../4393/stages.mjs';

export const PLANTED_TARGET = join(targetDir(), 'acceptance-4393-redraft-5297');
export const PLANTED_BUILDS = [
  ['deep-show', ['-p', 'deep-show', '--bin', 'deep-show', '--features', 'deep-threads/env-plants']],
  ['deep-replica', ['-p', 'deep-threads', '-p', 'deep-replica', '--bin', 'deep-replica', '--features', 'deep-replica/chrome-fixture,deep-threads/env-plants']],
];

export function failedPlantedBuilds() {
  const failed = {};
  for (const [name, args] of PLANTED_BUILDS) {
    const run = granted('build', ['cargo', 'build', '--locked', '--release', ...args], { env: { CARGO_TARGET_DIR: PLANTED_TARGET } });
    if (run.status !== 0) failed[name] = `the planted build \`cargo build --locked --release ${args.join(' ')}\` into ${relative(REPO, PLANTED_TARGET)} exited ${run.status}: ${tail(run.stderr)}`;
  }
  return failed;
}

export const unbuilt = (failed) => Object.entries(failed).map(([name, why]) => `BLOCKED: ${name}: ${why}`);

export function builtPlantedStages(failed) {
  const built = PLANTED_BUILDS.map(([name]) => name).filter((name) => !failed[name]);
  return Object.fromEntries(Object.entries(STAGES).filter(([name]) => built.includes(name.split(' ')[0])));
}
