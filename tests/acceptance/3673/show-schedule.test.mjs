import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CAP, REPO, cargo, shown } from './helpers.mjs';

const EVIDENCE = 'docs/evidence/3173/README.md';
const SNAPSHOT_TEST = 'the_published_schedule_matches_its_committed_snapshot';

test('#3673.ad4c88fb the landing that made the schedule and its snapshot differ is named: its pull request and its merge commit', () => {
  assert.ok(existsSync(join(REPO, EVIDENCE)), `${EVIDENCE} is not there`);
  const text = readFileSync(join(REPO, EVIDENCE), 'utf8');
  const section = /^## The landing\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1];
  assert.ok(section, `${EVIDENCE} has no "## The landing" section`);
  assert.match(section, /PR #\d+/, `the landing section names no pull request\n${section}`);
  assert.match(section, /merged as `[0-9a-f]{7,40}`/, `the landing section names no merge commit\n${section}`);
  assert.match(section, /full\.json/, `the landing section does not say which snapshot it left behind\n${section}`);
});

test('#3673.3cf00073 cargo test -p deep-show --bin deep-show --locked passes the published schedule\'s snapshot test', { timeout: CAP }, async () => {
  const ran = await cargo(['test', '-p', 'deep-show', '--bin', 'deep-show', '--locked', SNAPSHOT_TEST]);
  const text = `${ran.stdout}\n${ran.stderr}`;
  assert.doesNotMatch(text, new RegExp(`^test (?:\\S+::)?${SNAPSHOT_TEST} \\.\\.\\. FAILED$`, 'm'), `the snapshot test failed\n${shown(ran)}`);
  assert.match(text, new RegExp(`^test (?:\\S+::)?${SNAPSHOT_TEST} \\.\\.\\. ok$`, 'm'), `the snapshot test did not pass\n${shown(ran)}`);
  assert.match(text, /^test result: ok\. 1 passed; 0 failed/m, shown(ran));
});
