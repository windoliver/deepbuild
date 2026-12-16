import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useCertificate } from '../549/helpers.ts';
import { startRelay, useRelayBins, useRelays } from '../281/helpers.ts';
import { AC, oversizeFailures, unmaskingFailures } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();

describe(`${AC[2]} the relay's own RFC 6455 framer unmasks client frames and refuses frames past frame_bytes`, () => {
  it(`${AC[2]} on the shipped relay, a join and a relay@1 frame masked with non-zero keys arrive intact at the other copy, and a client frame without the mask bit closes its sender and reaches no one`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    none(await unmaskingFailures(relay, certs().ca, 'the shipped relay'), 'the shipped relay unmasks every client frame and refuses an unmasked one');
  }, TIMEOUT);

  it(`${AC[2]} on the shipped relay, a frame of exactly the hello's frame_bytes arrives intact, and one a byte past it closes its sender, tells the other copy {closed: {reason: "size"}} and reaches no one`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    none(await oversizeFailures(relay, certs().ca, 'the shipped relay'), 'the shipped relay refuses a frame past frame_bytes');
  }, TIMEOUT);

  it(`${AC[2]} (planted) a framer that skips client-to-server unmasking (deep-relay --planted skips_unmasking) is caught`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'skips_unmasking' });
    const failures = await unmaskingFailures(relay, certs().ca, 'deep-relay --planted skips_unmasking');
    expect(failures.some((f) => /masked with key/.test(f)), `the planted framer that skips unmasking is caught:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} (planted) a framer that accepts oversized frames (deep-relay --planted accepts_oversized_frames) is caught`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'accepts_oversized_frames' });
    const failures = await oversizeFailures(relay, certs().ca, 'deep-relay --planted accepts_oversized_frames');
    expect(failures.some((f) => /past frame_bytes/.test(f)), `the planted framer that accepts oversized frames is caught:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
