import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { REPO, changedSince, mergeBase, notOnMetal, onMac } from './helpers.ts';

const SUITE = 'tests/acceptance/465';

describe('#2692 a render-back still draws mirror, flare, water, glass and blur', () => {
  it('tests/acceptance/465 is unchanged from the merge base and passes on Metal', (ctx) => {
    expect(changedSince(mergeBase(), SUITE), `${SUITE} is unchanged from the merge base`).toBe('');
    if (!onMac()) return ctx.skip(notOnMetal());
    const r = spawnSync('npx', ['vitest', 'run', '--root', SUITE, '--no-file-parallelism', '--testTimeout=600000'], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 5_400_000, killSignal: 'SIGKILL',
    });
    const tail = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.slice(-6000);
    expect(r.status, `npx vitest run --root ${SUITE} passes on Metal:\n${tail}`).toBe(0);
  }, 5_600_000);
});
