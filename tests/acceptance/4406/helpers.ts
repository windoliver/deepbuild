import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { afterAll, afterEach } from 'vitest';
import { openEgress, type Egress } from '../../../packages/supervisor/src/egress.ts';

export const AC = {
  hostMismatch: '#4406.8e0e558c',
  headerName: '#4406.8d2ad1a2',
  ipv6: '#4406.13c87b5b',
  planted: '#4406.a13339e4',
} as const;

export const FAKE_VALUE = 'dh4406-FAKE-api-key-not-a-secret-Wq3n';
export const TEST_MS = 60_000;
const ANSWER_MS = 20_000;

const afterTheTest: (() => Promise<void> | void)[] = [];
const afterTheFile: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const stop of afterTheTest.splice(0).reverse()) await stop(); });
afterAll(async () => { for (const stop of afterTheFile.splice(0).reverse()) await stop(); });

export interface UpstreamTls { key: string; cert: string }

export function upstreamCertificateTheFilterTrusts(): UpstreamTls {
  const dir = mkdtempSync(join(tmpdir(), 'dh4406-'));
  afterTheFile.push(() => rmSync(dir, { recursive: true, force: true }));
  const cnf = join(dir, 'openssl.cnf');
  writeFileSync(cnf, [
    '[req]', 'distinguished_name = dn', '[dn]',
    '[v3_ca]', 'basicConstraints = critical,CA:TRUE', 'keyUsage = critical,keyCertSign,cRLSign', 'subjectKeyIdentifier = hash',
    '[v3_leaf]', 'basicConstraints = CA:FALSE', 'keyUsage = critical,digitalSignature,keyEncipherment', 'extendedKeyUsage = serverAuth',
    'subjectAltName = DNS:localhost,IP:127.0.0.1,IP:::ffff:127.0.0.1', '',
  ].join('\n'));
  const ssl = (...args: string[]) => execFileSync('/usr/bin/openssl', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } });
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=dh4406 stub upstream test CA', '-config', cnf, '-extensions', 'v3_ca');
  ssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'api.key', '-out', 'api.csr', '-subj', '/CN=localhost', '-config', cnf);
  ssl('x509', '-req', '-in', 'api.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'api.pem', '-days', '2', '-extfile', cnf, '-extensions', 'v3_leaf');
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), readFileSync(join(dir, 'ca.pem'), 'utf8')]);
  return { key: readFileSync(join(dir, 'api.key'), 'utf8'), cert: readFileSync(join(dir, 'api.pem'), 'utf8') };
}

export interface Received { method: string; url: string; headers: http.IncomingHttpHeaders }
export interface Upstream { port: number; received: Received[] }

export async function stubUpstreamOnLoopback(certificate: UpstreamTls): Promise<Upstream> {
  const received: Received[] = [];
  const server = https.createServer(certificate, (req, res) => {
    received.push({ method: req.method ?? '', url: req.url ?? '', headers: { ...req.headers } });
    req.resume();
    req.on('end', () => res.writeHead(200, { 'content-type': 'text/plain' }).end('dh4406 stub upstream\n'));
  });
  await new Promise<void>((listening, failed) => { server.once('error', failed); server.listen(0, '127.0.0.1', listening); });
  afterTheTest.push(() => new Promise<void>((closed) => { server.closeAllConnections(); server.close(() => closed()); }));
  return { port: (server.address() as AddressInfo).port, received };
}

export interface Filter { egress: Egress; standIn: string; refused: string[] }

export async function filterHoldingOneCredentialFor(hosts: string[]): Promise<Filter> {
  const refused: string[] = [];
  const egress = await openEgress([{ env: 'API_KEY', value: FAKE_VALUE, hosts }], (r) => { refused.push(r.operation); });
  afterTheTest.push(() => egress.close());
  return { egress, standIn: egress.standIns.API_KEY ?? '', refused };
}

export async function filterHoldingNoCredential(): Promise<{ egress: Egress; targets: string[] }> {
  const targets: string[] = [];
  const egress = await openEgress([], (r) => { targets.push(r.target); });
  afterTheTest.push(() => egress.close());
  return { egress, targets };
}

function connectThrough(egress: Egress, authority: string): Promise<{ status: number; socket: Socket }> {
  return new Promise((answered, failed) => {
    const request = http.request({ host: '127.0.0.1', port: egress.port, method: 'CONNECT', path: authority });
    request.on('connect', (res, socket) => {
      socket.on('error', () => undefined);
      afterTheTest.push(() => { socket.destroy(); });
      answered({ status: res.statusCode ?? 0, socket });
    });
    request.on('error', failed);
    request.end();
  });
}

export async function statusOfConnectTo(egress: Egress, authority: string): Promise<number> {
  return (await connectThrough(egress, authority)).status;
}

export function hostAndPortOf(target: string): { host: string; port: number } {
  const colon = target.lastIndexOf(':');
  return { host: target.slice(0, colon).replace(/^\[|\]$/g, ''), port: Number(target.slice(colon + 1)) };
}

async function tlsThrough(egress: Egress, authority: string): Promise<tls.TLSSocket | number> {
  const { status, socket } = await connectThrough(egress, authority);
  if (status !== 200) return status;
  return new Promise((secured, failed) => {
    const run = tls.connect({ socket, ca: readFileSync(join(egress.dir, 'run-ca.pem')), checkServerIdentity: () => undefined }, () => secured(run));
    run.on('error', failed);
  });
}

export interface Answer { status: number | null; body: string }

export async function answerThroughTunnel(egress: Egress, authority: string, requestLines: string[]): Promise<Answer> {
  const run = await tlsThrough(egress, authority);
  if (typeof run === 'number') return { status: run, body: 'the filter answered CONNECT itself' };
  return new Promise((answered) => {
    let text = '';
    const done = (): void => {
      clearTimeout(waited);
      const [head = '', ...rest] = text.split('\r\n\r\n');
      const status = /^HTTP\/1\.1 (\d{3})/.exec(head)?.[1];
      answered({ status: status ? Number(status) : null, body: rest.join('\r\n\r\n') });
    };
    // deadline: bounds one wait for the filter's answer, so a filter that never answers fails the assertion with no status
    const waited = setTimeout(done, ANSWER_MS);
    run.setEncoding('latin1');
    run.on('data', (d: string) => { text += d; });
    run.on('close', done);
    run.write(`${[...requestLines, 'Connection: close'].join('\r\n')}\r\n\r\n`);
  });
}

export async function certificatePresentedFor(egress: Egress, authority: string): Promise<X509Certificate | number> {
  const run = await tlsThrough(egress, authority);
  if (typeof run === 'number') return run;
  const presented = run.getPeerX509Certificate();
  run.destroy();
  return presented ?? 0;
}

function derItem(der: Buffer, at: number): { tag: number; start: number; end: number } {
  const first = der[at + 1]!;
  if (first < 0x80) return { tag: der[at]!, start: at + 2, end: at + 2 + first };
  const lengthBytes = first & 0x7f;
  return { tag: der[at]!, start: at + 2 + lengthBytes, end: at + 2 + lengthBytes + der.readUIntBE(at + 2, lengthBytes) };
}

export function ipSubjectAltNamesInHex(certificate: X509Certificate): string[] {
  const der = certificate.raw;
  const extension = der.indexOf(Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x11]));
  if (extension === -1) return [];
  const names = derItem(der, derItem(der, extension + 5).start);
  const found: string[] = [];
  for (let at = names.start; at < names.end;) {
    const name = derItem(der, at);
    if (name.tag === 0x87) found.push(der.subarray(name.start, name.end).toString('hex'));
    at = name.end;
  }
  return found;
}
