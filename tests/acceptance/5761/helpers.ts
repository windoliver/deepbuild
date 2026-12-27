import { spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { lastJson, runAsync } from '../309/helpers.ts';
import { LATE, within } from '../281/helpers.ts';
import { REPO, arr, isObject, obj, show, str, type Certs, type JsonObject, type JsonValue } from '../549/helpers.ts';

export const AC = {
  1: 'AC1 #5761.f240f9d7',
  2: 'AC2 #5761.308c340e',
  3: 'AC3 #5761.24e9c2b8',
} as const;

export type Transport = 'datagram' | 'websocket';

export const DESIGN = 'docs/technical-design.md';
export const readDesign = (): string => readFileSync(join(REPO, DESIGN), 'utf8');

const relayProtocolLines = (design: string): string[] => {
  const lines = design.split('\n');
  const start = lines.indexOf('#### Relay protocol');
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,4} /.test(l));
  return end < 0 ? rest : rest.slice(0, end);
};

export function datagramDesignFindings(design: string): string[] {
  const lines = relayProtocolLines(design);
  if (lines.length === 0) return [`${DESIGN} has no section Relay protocol`];
  const name = lines.filter((l) => /datagram transport/i.test(l)).map((l) => /`([a-z][a-z0-9-]*@\d+)`/.exec(l)?.[1]).find((n) => n !== undefined);
  if (name === undefined) return ['Relay protocol names no datagram transport'];
  const findings: string[] = [];
  if (/^relay@\d+$/.test(name)) findings.push(`Relay protocol names its datagram transport ${name}, a relay protocol's own name`);
  if (!lines.some((l) => /negotiat/i.test(l) && l.includes(name) && /QUIC/.test(l) && /WebTransport/.test(l))) findings.push(`Relay protocol doesn't say how the app, over QUIC, and the web player, over WebTransport, negotiate ${name}`);
  if (!lines.some((l) => /fallback|falls back/i.test(l) && /WebSocket/.test(l))) findings.push(`Relay protocol gives ${name} no fallback to the WebSocket`);
  return findings;
}

export interface Relay { host: string; url: string; datagram: JsonValue | undefined; stop: () => Promise<void> }

export async function startRelay(bin: string, certs: Certs, o: { port?: number; planted?: string } = {}): Promise<Relay> {
  const args = ['--listen', `127.0.0.1:${o.port ?? 0}`, '--cert', certs.cert, '--key', certs.key, ...(o.planted ? ['--planted', o.planted] : [])];
  const child = spawn(bin, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-2000); });
  const exited = once(child, 'exit');
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGTERM');
    if ((await within(exited, 5_000)) === LATE) { child.kill('SIGKILL'); await exited; }
  };
  const said = `deep-relay${o.planted ? ` --planted ${o.planted}` : ''}`;
  const firstLine = once(createInterface({ input: child.stdout }), 'line').then(([line]) => String(line));
  const line = await within(Promise.race([firstLine, exited.then(([code, signal]) => { throw Error(`${said} exited ${String(signal ?? code)} before it listened; stderr: ${stderr.trim()}`); })]), 60_000);
  if (line === LATE) { await stop(); throw Error(`${said} printed no line within 60 s; stderr: ${stderr.trim()}`); }
  const first = obj(JSON.parse(line) as JsonValue, `${said}'s first line`);
  const host = str(first['listening'], `${said}'s first line's listening`);
  return { host, url: `https://${host}`, datagram: first['datagram'], stop };
}

export async function holdUdpPort(): Promise<{ port: number; release: () => Promise<void> }> {
  const socket = createSocket('udp4');
  const listening = once(socket, 'listening');
  socket.bind(0, '127.0.0.1');
  await listening;
  return { port: socket.address().port, release: () => new Promise((done) => { socket.close(() => done()); }) };
}

export interface SuiteReport { status: JsonValue | undefined; exit: number | null; checks: Record<string, { status: JsonValue | undefined; failures: string[] }>; connections: { match: string; sent: string[]; received: string[] }[]; raw: JsonObject }

export async function relaySuiteOver(transport: Transport, bin: string, relay: Relay, ca: string): Promise<SuiteReport> {
  const ran = await runAsync([bin, '--relay', relay.url, '--ca', ca, '--transport', transport], { timeoutMs: 900_000 });
  const what = `deep-relay-suite --transport ${transport}`;
  if (ran.timedOut) throw Error(`${what} did not finish within 15 minutes`);
  const raw = obj(lastJson(ran.stdout) ?? undefined, `${what}'s last line (exit ${String(ran.status)}; stderr: ${ran.stderr.slice(-800)})`);
  const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map(String) : []);
  return {
    status: raw['status'], exit: ran.status, raw,
    checks: Object.fromEntries(Object.entries(obj(raw['checks'], `${what}: checks`)).map(([name, c]) => [name, isObject(c) ? { status: c['status'], failures: strings(c['failures']) } : { status: undefined, failures: [show(c)] }])),
    connections: arr(raw['connections'], `${what}: connections`).filter(isObject).map((c) => ({ match: String(c['match']), sent: strings(c['sent']), received: strings(c['received']) })),
  };
}
