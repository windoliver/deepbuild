import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { REPO, coreBinary, coreDigest, suppliedCore } from './core.ts';
import { BASE, PLATFORM, RECORD, RECORD_COMMAND, compareRun, playRun, type Played, type Recorded } from './pictures.ts';
import { SCRIPT_3222, SUITE_806 } from './scenarios.ts';

const PROGRAM = ['crates', 'packages', 'Cargo.toml', 'Cargo.lock'];

test('records each writer layer\'s picture hash in every presented of the merge base\'s canvas core over #806\'s suite and #3222\'s 16-session script', async () => {
  if (!suppliedCore()) throw Error(`BLOCKED: give the merge base's build as DEEP_BIN_DIR: ${RECORD_COMMAND}`);
  coreBinary();
  const diff = spawnSync('git', ['-C', REPO, 'diff', '--quiet', BASE, '--', ...PROGRAM], { encoding: 'utf8' });
  if (diff.status !== 0) throw Error(`BLOCKED: this checkout's ${PROGRAM.join(', ')} differ from ${BASE.slice(0, 9)}, so what it plays isn't the merge base's: ${diff.stderr}`);
  const runs: Played[] = [];
  for (const run of [...SUITE_806, ...SCRIPT_3222]) {
    const first = await playRun(run);
    const again = compareRun(first, await playRun(run));
    if (again.blocked || again.differences.length) throw Error(`BLOCKED: two plays of ${run.name} on the same core differ, so it has no record: ${again.blocked ?? again.differences.slice(0, 5).join('; ')}`);
    runs.push(first);
    console.log(`${run.name}: ${first.lines.length} lines, ${first.presented.length} presented, ${again.compared} writer layers' pictures the same in two plays`);
  }
  const recorded: Recorded = { commit: BASE, platform: PLATFORM, core: coreDigest(), command: RECORD_COMMAND, runs };
  writeFileSync(RECORD, `${JSON.stringify(recorded, null, 1)}\n`);
  console.log(`${RECORD}: ${runs.length} runs, ${runs.reduce((n, r) => n + r.presented.length, 0)} presented`);
}, 60 * 60_000);
