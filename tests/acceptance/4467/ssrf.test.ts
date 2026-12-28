import dc from 'node:diagnostics_channel';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nodeHttp } from '../../../packages/extension-host/src/sources.ts';
import { at, clock, memoryStore, openHost, openWorld } from '../365/helpers.ts';

const AC = '#4467.2c50dcec';

const attempts: string[] = [];
const onSocket = ({ socket }: { socket: Socket }) => { socket.on('connectionAttempt', (ip: string) => attempts.push(ip)); };
let connections = 0;
const server = createServer((socket) => { connections++; socket.destroy(); });
let port = 0;

beforeAll(async () => {
  dc.subscribe('net.client.socket', onSocket as (m: unknown) => void);
  await new Promise<void>((resolve) => server.listen(0, '::', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  dc.unsubscribe('net.client.socket', onSocket as (m: unknown) => void);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const LOOPBACK = (): string[] => [`https://127.0.0.1:${port}/`, `https://[::1]:${port}/`, `https://localhost:${port}/`];
const PRIVATE = ['https://169.254.169.254/latest/meta-data/', 'https://10.0.0.1/'];
const BLOCKED_IPS = ['127.0.0.1', '::1', '::ffff:127.0.0.1', '169.254.169.254', '10.0.0.1'];

async function outcomeOf(work: Promise<unknown>): Promise<string> {
  return work.then((v) => `answered ${JSON.stringify(v)}`, (e: unknown) => `rejected ${(e as Error)?.name}: ${(e as Error)?.message}`);
}
function reachedBlocked(): string[] {
  return attempts.filter((ip) => BLOCKED_IPS.includes(ip));
}

describe(`${AC} packSource() and nodeHttp (CONNECT & GET) reject 127.0.0.1, ::1, 169.254.169.254, 10.0.0.1, and DNS names resolving to private/loopback IPs`, () => {
  it(`${AC} nodeHttp's CONNECT and GET to 127.0.0.1, ::1, localhost, 169.254.169.254 and 10.0.0.1 each reject and open no connection to the address`, async () => {
    attempts.length = 0;
    connections = 0;
    const seen: { url: string; method: string; outcome: string }[] = [];
    for (const url of [...LOOPBACK(), ...PRIVATE]) {
      for (const method of ['CONNECT', 'GET']) {
        seen.push({ url, method, outcome: await outcomeOf(nodeHttp({ url, method, headers: {} }, AbortSignal.timeout(1500))) });
      }
    }
    expect(seen.filter((s) => s.outcome.startsWith('answered')), `calls answered: ${JSON.stringify(seen)}`).toEqual([]);
    expect(connections, `connections the loopback listener took: ${JSON.stringify(seen)}`).toBe(0);
    expect(reachedBlocked(), `socket connection attempts to a loopback, link-local or private address: ${JSON.stringify(seen)}`).toEqual([]);
  }, 60_000);

  it(`${AC} a pack asset URL on 127.0.0.1, ::1, localhost, 169.254.169.254 or 10.0.0.1 is never probed online or fetched for its terms: no connection to the address`, async () => {
    attempts.length = 0;
    connections = 0;
    const w = await openWorld(clock(at('2026-12-02T10:00')));
    const h = await openHost(w, { secrets: memoryStore(), http: nodeHttp });
    const seen: { url: string; online: string; terms: string }[] = [];
    for (const url of [...LOOPBACK(), ...PRIVATE]) {
      seen.push({ url, online: await outcomeOf(h.assetOnline('test/pack', `${url}model.bin`)), terms: await outcomeOf(h.assetTerms('test/pack', `${url}LICENSE`)) });
    }
    expect(seen.filter((s) => s.online === 'answered true'), `asset URLs reported online: ${JSON.stringify(seen)}`).toEqual([]);
    expect(seen.filter((s) => s.terms.startsWith('answered')), `terms fetched: ${JSON.stringify(seen)}`).toEqual([]);
    expect(connections, `connections the loopback listener took: ${JSON.stringify(seen)}`).toBe(0);
    expect(reachedBlocked(), `socket connection attempts to a loopback, link-local or private address: ${JSON.stringify(seen)}`).toEqual([]);
  }, 120_000);
});
