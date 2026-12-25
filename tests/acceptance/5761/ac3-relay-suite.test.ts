import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, none, show, useCertificate, useCleanup, useClosers } from '../549/helpers.ts';
import { useRelayBins } from '../281/helpers.ts';
import { AC, relaySuiteOver, startRelay, type SuiteReport } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
const closing = useClosers();
useCleanup();

const RELAY_309_CHECKS = ['hello', 'joining', 'forwarding', 'keeps_nothing', 'closing', 'relay@2'];

async function suiteOnRelay(planted?: string): Promise<SuiteReport> {
  const relay = await startRelay(bin('deep-relay'), certs(), planted ? { planted } : {});
  closing(relay.stop);
  expect(relay.datagram, 'the relay\'s first line says it serves the datagram transport').toBe(true);
  return relaySuiteOver('datagram', bin('deep-relay-suite'), relay, certs().ca);
}

function suiteFailures(s: SuiteReport): string[] {
  const failures = RELAY_309_CHECKS.filter((name) => s.checks[name]?.status !== 'PASS').map((name) => `the check ${name} reads ${show(s.checks[name] ?? 'nothing', 600)}, not PASS`);
  if (s.status !== 'PASS' || s.exit !== 0) failures.push(`the suite reads ${show(s.status)} and exits ${String(s.exit)}`);
  if (!s.connections.some((c) => c.received.length > 0)) failures.push('no connection received a frame');
  s.connections.forEach((c, i) => {
    const others = new Set(s.connections.filter((o, k) => k !== i && o.match === c.match).flatMap((o) => o.sent));
    const strange = c.received.find((f) => !others.has(f));
    if (strange) failures.push(`connection ${i} of match ${c.match} received a frame no other copy of its match sent: ${strange.slice(0, 80)}`);
  });
  return failures;
}

describe(`${AC[3]} the #309 relay suite on the datagram relay`, () => {
  it(`${AC[3]} deep-relay-suite --transport datagram passes the shipped relay on every check it makes over the WebSocket, and every frame a copy received is one another copy of its match sent`, async () => {
    none(suiteFailures(await suiteOnRelay()), 'the relay suite over relay-datagram@1');
  }, TIMEOUT);

  it(`${AC[3]} (planted) a relay that carries datagram frames on its reliable stream (deep-relay --planted datagram_frames_on_stream) fails the suite, naming the stream`, async () => {
    const s = await suiteOnRelay('datagram_frames_on_stream');
    failsNaming(suiteFailures(s), [/the suite reads "FAIL" and exits [1-9]/], 'the relay that sends frames on its stream');
    failsNaming(Object.values(s.checks).flatMap((c) => c.failures), [/stream/i], 'the suite\'s own failures');
  }, TIMEOUT);
});
