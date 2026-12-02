import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AC1, MINUTE, baseBytes, blocked, cleanup, grantsIn, makeWorld, plantedFailure, run, shown, writePlanted } from './helpers.ts';

afterEach(cleanup);

async function leaseThroughTheLink(plant?: (copy: string) => void): Promise<void> {
  const w = makeWorld(plant);
  const lease = join(w.link, 'scripts', 'lease');
  const ran = await run(lease, ['sh', '-c', 'echo RAN; exit 7'], { ...w.env, DEEP_LEASE_WAIT: '1' }, w.empty);
  const said = shown(JSON.stringify({ status: ran.status, signal: ran.signal, stdout: ran.stdout, stderr: ran.stderr }));
  expect(ran.stdout.split('\n'), `${AC1} ${shown(lease)} sh -c 'echo RAN; exit 7' never ran its command: it printed no RAN line: ${said}`).toContain('RAN');
  expect(ran.status, `${AC1} scripts/lease through the link exits with its command's status, 7: ${said}`).toBe(7);
  const grants = grantsIn(w.table).filter((entry) => entry.class === 'build');
  expect(grants.length, `${AC1} the command ran under a build grant of the test's own throttle table at ${shown(w.table)}: ${said}`).toBeGreaterThan(0);
}

describe(`${AC1} scripts/lease from a checkout reached through a link runs its command under its grant`, () => {
  it(`${AC1} from a copy of scripts/ reached through a link, scripts/lease sh -c 'echo RAN; exit 7' prints RAN and exits 7, under a grant of the test's own table`, () => leaseThroughTheLink(), 2 * MINUTE);

  it(`${AC1} (wrong program) a planted throttle.mjs that keeps the base's comparison prints no RAN, exits 0 and fails`, async () => {
    const right = await plantedFailure(() => leaseThroughTheLink());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    cleanup();
    const throttle = baseBytes('scripts/throttle.mjs');
    const failure = await plantedFailure(() => leaseThroughTheLink((copy) => writePlanted(join(copy, 'scripts', 'throttle.mjs'), throttle)));
    expect(failure).toMatch(/never ran its command: it printed no RAN line/);
    expect(failure).toMatch(/"status":0/);
  }, 2 * MINUTE);
});
