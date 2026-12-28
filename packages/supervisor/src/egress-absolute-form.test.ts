import { readFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import type * as Tls from 'node:tls';
import { expect, test, vi } from 'vitest';
import { openEgress } from './egress.js';

const upstream = vi.hoisted(() => ({ sent: [] as string[], heard: (): void => undefined }));
vi.mock('node:https', () => ({ default: { request: (o: { path: string }) => { upstream.sent.push(o.path); upstream.heard(); return { on: () => undefined, end: () => undefined }; } } }));
vi.mock('node:tls', async (actual) => ({
  ...(await actual<typeof Tls>()),
  connect: (_o: unknown, connected: () => void) => { queueMicrotask(connected); return { getPeerCertificate: () => ({}), destroy: () => undefined, on: () => undefined }; },
}));

const VALUE = 'fake-value-not-a-secret';

async function statusOfRequestLineInTunnel(requestLine: string): Promise<{ status: string; refused: string[] }> {
  const refused: string[] = [];
  const egress = await openEgress([{ env: 'API_KEY', value: VALUE, hosts: ['127.0.0.1'] }], (r) => refused.push(r.operation));
  let run: Tls.TLSSocket | undefined;
  try {
    const { connect } = await vi.importActual<typeof Tls>('node:tls');
    const status = await new Promise<string>((done) => {
      upstream.heard = () => done('sent on');
      const tunnel = http.request({ host: '127.0.0.1', port: egress.port, method: 'CONNECT', path: '127.0.0.1:443' });
      tunnel.on('connect', (_res, socket) => {
        const tls = (run = connect({ socket, host: '127.0.0.1', ca: readFileSync(join(egress.dir, 'run-ca.pem')) }, () => {
          tls.write(`${requestLine}\r\nhost: 127.0.0.1\r\nauthorization: Bearer ${egress.standIns.API_KEY}\r\n\r\n`);
        }));
        tls.once('data', (answer: Buffer) => done(answer.toString('latin1').split('\r\n')[0]!));
        tls.on('error', () => undefined);
      });
      tunnel.end();
    });
    return { status, refused };
  } finally {
    if (run) await new Promise<void>((closed) => { run!.once('close', () => closed()); run!.destroy(); });
    await egress.close();
  }
}

test('an absolute-form request URL naming another authority than the tunnel is refused as host-mismatch and never sent on', async () => {
  upstream.sent = [];
  const answer = await statusOfRequestLineInTunnel('GET https://other.example/v1/items HTTP/1.1');
  expect({ ...answer, sent: upstream.sent }).toEqual({ status: 'HTTP/1.1 403 Forbidden', refused: ['host-mismatch'], sent: [] });
});

test('an absolute-form request URL over plain http to the tunnel\'s own host is refused as host-mismatch and never sent on', async () => {
  upstream.sent = [];
  const answer = await statusOfRequestLineInTunnel('GET http://127.0.0.1/v1/items HTTP/1.1');
  expect({ ...answer, sent: upstream.sent }).toEqual({ status: 'HTTP/1.1 403 Forbidden', refused: ['host-mismatch'], sent: [] });
});
