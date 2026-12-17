import { describe, expect, it } from 'vitest';
import { TIMEOUT, useCertificate } from '../549/helpers.ts';
import { AC, startUnder, useReleaseRelay, type Started } from './helpers.ts';

const bin = useReleaseRelay();
const certs = useCertificate();

function refused(r: Started, named: RegExp[], what: string): void {
  expect(r.listened, `${what} is refused at start, not listening; stderr: ${r.stderr}`).toBe(false);
  expect(r.exit, `${what} exits with a failure; stderr: ${r.stderr}`).not.toBe(0);
  expect(r.exit, `${what} exits by itself within 10 s; stderr: ${r.stderr}`).not.toBeNull();
  for (const n of named) expect(r.stderr, `${what} says why on stderr`).toMatch(n);
}

describe(`${AC[5]} --connections is bounded by 65,536 and by what the process may open`, () => {
  it(`${AC[5]} --connections 70000 is refused at start, naming the bound 65,536, and 65,536 itself is taken`, async () => {
    refused(await startUnder(bin(), certs(), 70_000), [/65,?536/], 'deep-relay --connections 70000');
    const most = await startUnder(bin(), certs(), 65_536);
    expect(most.listened, `deep-relay --connections 65536 listens; stderr: ${most.stderr}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} --connections 8192 in a process that may open 1,024 files is refused at start, naming both numbers`, async () => {
    refused(await startUnder(bin(), certs(), 8_192, 1_024), [/\b8,?192\b/, /\b1,?024\b/], 'deep-relay --connections 8192 under ulimit -n 1024');
  }, TIMEOUT);
});
