import test from 'node:test';
import { cargo, metadata, plantedRun, settle } from './drive.mjs';
import { judgePlanted, judgeWarnRun, plantedRunArgs, scopeOf, warnRunArgs } from './judges.mjs';

const AC1 = 'AC1 #2382.36fb0a99';

test(`${AC1} the warn-level clippy run over each scope crate prints no disallowed_methods, disallowed_types, iter_over_hash_type, fn_to_numeric_cast_any or static_mut_refs warning, and prints each for a planted crate`, { timeout: 75 * 60_000 }, async (t) => {
  const scope = scopeOf(await metadata());
  t.diagnostic(`${scope.crates.length} scope crates: ${scope.crates.map((crate) => crate.name).join(', ')}`);
  const run = await cargo(warnRunArgs(scope.crates.filter((crate) => crate.member).map((crate) => crate.name)), { minutes: 55, env: { CARGO_INCREMENTAL: '0', CLIPPY_CONF_DIR: 'lint/canvas' } });
  const printed = judgeWarnRun(run, scope);
  t.diagnostic(`the run exited ${run.status ?? run.signal}: ${printed[0] ?? 'no warning of the five lints'}`);
  const planted = judgePlanted(await plantedRun(plantedRunArgs));
  t.diagnostic(`the planted crate: ${planted.length ? planted[0] : 'every planted call and each of the five lints is printed'}`);
  settle(AC1, [...printed, ...planted]);
});
