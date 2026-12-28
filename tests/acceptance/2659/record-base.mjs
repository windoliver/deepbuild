import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HERE, REPO, deepMotion } from './lib.mjs';
import { SUITES, fixturesOf, hashesOf } from './channels.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'acceptance-2659-record-'));
const recorded = join(scratch, 'recorded.jsonl');
writeFileSync(recorded, '');
const base = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).stdout.trim();
const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
if (!existsSync(vitest)) throw Error('vitest is not installed: run npm ci first');
const runs = SUITES.map((suite) => {
  const run = spawnSync(process.execPath, [vitest, 'run', '--config', join(HERE, 'record', 'vitest.config.mjs'), '--root', join(REPO, 'tests', 'acceptance', suite)], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1', RECORD_2659: recorded, RECORD_2659_SUITE: suite, RECORD_2659_REPO: REPO, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  const summary = `${run.stdout}`.split('\n').filter((l) => /Test Files|Tests /.test(l)).join('; ');
  return { suite, status: run.status, summary };
});
const fixtures = fixturesOf(readFileSync(recorded, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
rmSync(scratch, { recursive: true, force: true });
mkdirSync(join(HERE, 'fixtures'), { recursive: true });
writeFileSync(join(HERE, 'fixtures', 'documents.json'), `${JSON.stringify({ base, suites: runs, fixtures }, null, 1)}\n`);
const hashes = hashesOf(deepMotion(), fixtures);
writeFileSync(join(HERE, 'fixtures', 'base-hashes.json'), `${JSON.stringify({ base, hashes }, null, 1)}\n`);
console.log(JSON.stringify({ base, suites: runs, fixtures: fixtures.length, refused: hashes.filter((h) => !h.ok).length }));
