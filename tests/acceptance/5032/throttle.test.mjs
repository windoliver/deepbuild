import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BLUE, TEST, cleanup, throttleGranted } from './helpers.mjs';

after(cleanup);

test('#5032.e39505a7 throttle.mjs build -- true from a subfolder of ~/work/blue writes a granted entry whose checkout is ~/work/blue', TEST, () => {
  const { run, log, said, shown } = throttleGranted();
  assert.equal(run.status, 0, `the build grant ran \`true\` and exits with its status\n${said}`);
  const entries = log.filter((entry) => entry.event === 'granted' && entry.class === 'build' && entry.grant === 'top-level');
  assert.equal(entries.length, 1, `the test's own table's log holds one top-level build \`granted\` entry\n${shown}`);
  assert.equal(entries[0].checkout, BLUE, `the granted entry names the top folder of the git repository holding the working folder, with the home folder written ~\n${shown}`);
});
