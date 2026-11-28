// `deep lease` with a command that can't start (#3340, found by #3587's preflight tests): it says BLOCKED with the
// system's reason, in the throttle's form, and exits 127, with or without a hub; under nice the command's own exit
// read as a failed check. A command that can start still runs under the lease.
import { describe, expect, it } from 'vitest';
import { deep, withHub } from './hub.js';

const MISSING = '/nonexistent-3340/check';
const BLOCKED = new RegExp(`^BLOCKED deep lease: ${MISSING} could not start: spawn ${MISSING} ENOENT$`, 'm');

describe('deep lease and a command that cannot start', () => {
  it('with a hub running: a command that can start runs and keeps its exit; a missing one says BLOCKED and exits 127', async () => {
    await withHub(async (_root, home) => {
      const ran = await deep(home, home, ['lease', '--', process.execPath, '-e', 'console.log("ran"); process.exit(3)']);
      expect(ran.stdout, ran.stderr).toBe('ran\n');
      expect(ran.code, ran.stderr).toBe(3);
      expect(ran.stderr).not.toMatch(/BLOCKED|isn't answering/);
      const missing = await deep(home, home, ['lease', '--', MISSING]);
      expect(missing.stderr).toMatch(BLOCKED);
      expect(missing.code).toBe(127);
    });
  }, 60_000);

  it('with no hub: a missing command says BLOCKED and exits 127, not the hub notice and the shell\'s exit', async () => {
    const home = '/nonexistent-3340-home';
    const missing = await deep(home, '/', ['lease', '--', MISSING]);
    expect(missing.stderr).toMatch(BLOCKED);
    expect(missing.stderr).not.toMatch(/isn't answering|No such file or directory/);
    expect(missing.code).toBe(127);
    const bare = await deep(home, '/', ['lease', '--', 'no-such-command-3340']);
    expect(bare.stderr).toMatch(/^BLOCKED deep lease: no-such-command-3340 could not start: spawn no-such-command-3340 ENOENT$/m);
    expect(bare.code).toBe(127);
  });
});
