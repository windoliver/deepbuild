import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { connect as tlsConnect, createServer as createTlsServer, type TLSSocket } from 'node:tls';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { inconclusive, overLoad } from '../281/helpers.ts';
import {
  CHROME, Chrome, FULL, LIVE_MS, REPO, Script, TIMEOUT, arr, blocked, centreOf, checkOf, failsNaming, gaveUp, isObject, none, num, obj, pinOf, presented, promptOf, putEvidence,
  rng, runShow, scenario, serve, show, str, useBuilds, useCertificate, useChildren, useClosers, useTemp, type Certs, type CheckReport, type Door, type Message, type Prompt, type Reached, type Tab,
} from '../549/helpers.ts';
import { SETTLE, STEP_US, type JsonObject, type JsonValue, type Piece, type Play } from './fixtures.ts';

export { CHROME, Chrome, FULL, TIMEOUT, failsNaming, inconclusive, none, overLoad, pinOf, serve, show, useBuilds, useCertificate, useChildren, useClosers, useTemp };
export type { Certs, CheckReport, Door, Reached, Tab };

export const AC = {
  1: 'AC1 #6010.6b67030d',
  2: 'AC2 #6010.e2f889bd',
  3: 'AC3 #6010.7598d168',
  4: 'AC4 #6010.d446769e',
  5: 'AC5 #6010.9d8ab2d8',
  6: 'AC6 #6010.bfa1d665',
  7: 'AC7 #6010.58cf475d',
  8: 'AC8 #6010.59d8518f',
} as const;

export type HostPlanted = 'host_orders_by_arrival' | 'host_strips_after_serializing' | 'host_sleeps_fixed_16ms';
export type ExportPlanted = 'page_puts_token_in_query' | 'player_connects_at_load';

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export function useHostBuild(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6010-host-'));
    const path = [TOOLCHAIN, process.env['PATH'] ?? ''].join(':');
    const args = ['build', '--locked', '--release', '--bin', 'deep-net-host'];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' } });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/^\s*(Compiling|Finished|Blocking|Download|Locking|Updating)/.test(l)).join('\n').slice(-3000)}`;
    else copyFileSync(join(TARGET, 'release', 'deep-net-host'), join(dir, 'deep-net-host'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, 'the release binary deep-net-host builds beside deep-relay (README: The host)').toBe('');
    return join(dir, 'deep-net-host');
  };
}

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((done) => server.close(() => done()));
  return port;
}

export interface StepLine { step: number; startUs: number; visible: string }
export interface HostRecord { steps: number; joins: { player: number; step: number }[]; leaves: { player: number; step: number }[]; endStateHash: string; raw: JsonObject }
export interface Host { listening: string; links: string[]; steps: StepLine[]; pid: number; ended: () => Promise<HostRecord>; stderr: () => string }
export interface HostAsk { bundle: string; listen: string; certs: Certs; tokens: string[]; planted?: HostPlanted }

const hosts = new Set<ChildProcess>();
export function useHosts(): void {
  afterEach(() => { for (const c of hosts) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL'); hosts.clear(); });
}

const seatsOf = (v: JsonValue | undefined, what: string): { player: number; step: number }[] =>
  arr(v, what).map((x, i) => { const o = obj(x, `${what}[${i}]`); return { player: num(o['player'], `${what}[${i}].player`), step: num(o['step'], `${what}[${i}].step`) }; });
export function recordOf(v: JsonValue | undefined, what: string): HostRecord {
  const r = obj(v, what);
  arr(r['track'], `${what}.track`);
  return { steps: num(r['steps'], `${what}.steps`), joins: seatsOf(r['joins'], `${what}.joins`), leaves: seatsOf(r['leaves'], `${what}.leaves`), endStateHash: str(r['end_state_hash'], `${what}.end_state_hash`), raw: r };
}

export async function startHost(bin: string, dir: string, ask: HostAsk): Promise<Host> {
  const tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, ask.tokens.map((t) => `${t}\n`).join(''));
  const args = ['--bundle', ask.bundle, '--listen', ask.listen, '--cert', ask.certs.cert, '--key', ask.certs.key, '--tokens', tokens, ...(ask.planted ? ['--planted', ask.planted] : [])];
  const child = spawn(bin, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  hosts.add(child);
  const what = `deep-net-host ${ask.planted ? `--planted ${ask.planted}` : ''}`.trim();
  const links: string[] = [];
  const steps: StepLine[] = [];
  let record: JsonValue | undefined;
  let listening = '';
  let stderr = '';
  let pending = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-20_000); });
  let ready = (): void => {};
  const take = (line: string): void => {
    let v: JsonValue;
    try { v = JSON.parse(line) as JsonValue; } catch { return; }
    if (!isObject(v)) return;
    if (typeof v['listening'] === 'string') listening = v['listening'];
    if (typeof v['link'] === 'string') links.push(v['link']);
    if (typeof v['step'] === 'number') steps.push({ step: v['step'], startUs: Number(v['start_us']), visible: String(v['visible']) });
    if ('record' in v) record = v['record'];
    if (listening && links.length === ask.tokens.length) ready();
  };
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    pending += d;
    const lines = pending.split('\n');
    pending = lines.pop()!;
    for (const line of lines) take(line);
  });
  const exited = new Promise<number | null>((done) => child.once('close', (code) => { take(pending); done(code); }));
  const up = new Promise<void>((done, fail) => {
    ready = done;
    child.once('error', (e) => fail(Error(`${what} could not start: ${e.message}`)));
    void exited.then((code) => fail(Error(`${what} exited ${String(code)} before it printed its listening line and a link per token; stderr: ${stderr.slice(-1500)}`)));
  });
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(Error(`${what} printed no listening line and ${ask.tokens.length} links within 120 s; stderr: ${stderr.slice(-1500)}`)), 120_000); });
  try { await Promise.race([up, late]); } finally { clearTimeout(timer); }
  expect(listening, `${what} listens where --listen names: ${listening}`).toBe(ask.listen);
  return {
    listening, links, steps, pid: child.pid!, stderr: () => stderr,
    ended: async () => {
      let wait: NodeJS.Timeout | undefined;
      const code = await Promise.race([exited, new Promise<'late'>((done) => { wait = setTimeout(() => done('late'), LIVE_MS); })]);
      clearTimeout(wait);
      if (code === 'late') gaveUp(`${what} did not end its match within ${LIVE_MS / 60_000} minutes after its clients left`);
      expect(code, `${what} exits 0 once its match ended; stderr: ${stderr.slice(-1500)}`).toBe(0);
      expect(record, `${what} prints {"record": …} when the match ends (README: The host)`).toBeDefined();
      return recordOf(record, `${what}: record`);
    },
  };
}

export function fragmentFor(h: Host, tokens: readonly string[], token: string, what: string): string {
  const link = h.links[tokens.indexOf(token)];
  expect(link, `${what}: the host prints a link for ${token}`).toBeDefined();
  const at = link!.indexOf('#');
  expect(at >= 0 && link!.slice(at).includes(`token=${token}`), `${what}: the link's fragment carries token=${token}: ${link}`).toBe(true);
  expect(link!.slice(0, at), `${what}: the token is nowhere in the link but its fragment`).not.toContain(token);
  return link!.slice(at);
}

export function visibleAt(h: Host): Map<number, string> {
  return new Map(h.steps.map((s) => [s.step, s.visible]));
}

export interface Snapshot { step: number; hash: string }
export const snapshotOf = (v: JsonValue | undefined, what: string): Snapshot => { const s = obj(v, what); return { step: num(s['step'], `${what}.step`), hash: str(s['hash'], `${what}.hash`) }; };

export async function exportPiece(bin: string, evidence: string, piece: Piece, out: string, planted?: ExportPlanted): Promise<string> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.id, piece.doc);
  const k = s.add({ call: 'export', doc: piece.id, out, video: { codec: 'web' } });
  const sc = scenario({ evidence, docs: [{ id: piece.id }], calls: s.calls });
  const what = `the web export${planted ? ` (planted ${planted})` : ''}`;
  const r = await runShow(bin, planted ? { ...sc, planted } : sc, what);
  presented(r[0], `${what}: the piece`);
  expect(r[k]!['outcome'], `${what} delivers the bundle: ${show(r[k], 2000)}`).toBe('exported');
  return out;
}

export interface Scripted { token: string; plays?: Play[]; join_step?: number }
export interface ScriptedResult { token: string; player: number | null; code: string | null; firstSnapshot: Snapshot | null; snapshot: Snapshot | null }
export async function hostClients(bin: string, evidence: string, piece: Piece, ca: string, steps: number, clients: Scripted[], what: string): Promise<ScriptedResult[]> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.id, piece.doc);
  const k = s.add({ call: 'host_clients', doc: piece.id, steps, clients: clients as unknown as JsonValue[] });
  const r = await runShow(bin, scenario({ evidence, docs: [{ id: piece.id }], relayCa: ca, calls: s.calls }), what);
  presented(r[0], `${what}: the piece`);
  const rows = arr(obj(r[k], what)['clients'], `${what}: clients`);
  expect(rows.length, `${what}: one row per client asked`).toBe(clients.length);
  return rows.map((x, i) => {
    const c = obj(x, `${what}: clients[${i}]`);
    const snap = (v: JsonValue | undefined, w: string): Snapshot | null => (v === null || v === undefined ? null : snapshotOf(v, w));
    return {
      token: str(c['token'], `${what}: clients[${i}].token`), player: typeof c['player'] === 'number' ? c['player'] : null, code: typeof c['code'] === 'string' ? c['code'] : null,
      firstSnapshot: snap(c['first_snapshot'], `${what}: clients[${i}].first_snapshot`), snapshot: snap(c['snapshot'], `${what}: clients[${i}].snapshot`),
    };
  });
}

export interface AppAsk { evidence: string; piece: Piece; host: string; ca: string; link?: string; steps: number; plays?: Play[]; watch?: string; planted?: string }
export interface AppCopy { prompt: Prompt; after: Prompt | null; reply: JsonObject }
export async function appCopy(bin: string, ask: AppAsk, what: string): Promise<AppCopy> {
  putEvidence(ask.evidence, ask.piece.program.bytes);
  const world = (calls: JsonObject[]): JsonObject => {
    const sc = scenario({ evidence: ask.evidence, docs: [{ id: ask.piece.id, ...(ask.link ? { link: ask.link } : {}) }], relayCa: ask.ca, calls });
    return ask.planted ? { ...sc, planted: ask.planted } : sc;
  };
  const probe = new Script();
  probe.present(ask.piece.id, ask.piece.doc);
  const seen = probe.scope();
  const first = await runShow(bin, world(probe.calls), `${what}: the prompt`);
  presented(first[0], `${what}: the piece`);
  const prompt = promptOf(first[seen], `${what}: the scope`);
  expect(prompt, `${what}: a net.server@1 piece shows the app's Join prompt (state.join)`).not.toBeNull();
  expect(prompt!.text, `${what}: the Join prompt names the host`).toContain(ask.host);
  const s = new Script();
  s.present(ask.piece.id, ask.piece.doc);
  s.scope();
  s.click(centreOf(prompt!.button));
  const played = s.add({ call: 'play_match', panel: 'main', steps: ask.steps, ...(ask.plays ? { plays: ask.plays as unknown as JsonValue[] } : {}), ...(ask.watch ? { watch: ask.watch } : {}) });
  const after = s.scope();
  const r = await runShow(bin, world(s.calls), what);
  return { prompt: prompt!, after: promptOf(r[after], `${what}: the scope after the match`), reply: obj(r[played], `${what}: play_match`) };
}
export function playedSnapshot(reply: JsonObject, what: string): { player: number; snapshot: Snapshot } {
  expect(reply['code'], `${what}: play_match plays, not refuses: ${show(reply, 800)}`).toBeUndefined();
  return { player: num(reply['player'], `${what}: player`), snapshot: snapshotOf(reply['snapshot'], `${what}: snapshot`) };
}

export interface WebCopy { chrome: Chrome; tab: Tab; player: number; first: Snapshot }
export async function joinWeb(page: string, host: string, certs: Certs, closing: (c: () => Promise<void> | void) => void, what: string): Promise<WebCopy> {
  const chrome = await Chrome.open([pinOf(certs.cert)]);
  closing(() => chrome.close());
  const tab = await chrome.open(page);
  await tab.mustBeReady(what);
  const prompt = await tab.prompt();
  expect(prompt?.button, `${what}: the player draws its own Join prompt with a button: ${JSON.stringify(prompt)}`).toBeTruthy();
  expect(prompt!.text, `${what}: the player's Join prompt names the host`).toContain(host);
  await tab.click(prompt!.button!.x + prompt!.button!.w / 2, prompt!.button!.y + prompt!.button!.h / 2);
  const m = await webUntil(tab, (s) => s !== null, what);
  return { chrome, tab, player: num(m['player'], `${what}: probe().match.player`), first: snapshotOf(m['snapshot'], `${what}: probe().match.snapshot`) };
}
export async function webUntil(tab: Tab, done: (s: Snapshot | null) => boolean, what: string): Promise<JsonObject> {
  const until = Date.now() + LIVE_MS;
  for (;;) {
    const m = await tab.match().catch(() => null);
    const snap = m && isObject(m['snapshot']) ? snapshotOf(m['snapshot'], `${what}: probe().match.snapshot`) : null;
    if (m && typeof m['refused'] === 'string') expect.fail(`${what}: the web copy was refused ${m['refused']}`);
    if (m && done(snap)) return m;
    if (Date.now() > until) gaveUp(`${what}: the web copy's probe().match didn't reach what the test waits for within ${LIVE_MS / 60_000} minutes; last ${show(m, 400)}`);
    await sleep(250);
  }
}

export async function serverReplay(bin: string, evidence: string, piece: Piece, record: HostRecord, what: string): Promise<{ endStateHash: string; visible: Map<number, string> }> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.id, piece.doc);
  const k = s.add({ call: 'server_replay', doc: piece.id, record: record.raw });
  const r = await runShow(bin, scenario({ evidence, docs: [{ id: piece.id }], calls: s.calls }), what);
  presented(r[0], `${what}: the piece`);
  const out = obj(r[k], what);
  expect(out['code'], `${what}: server_replay answers, not refuses: ${show(out, 1500)}`).toBeUndefined();
  const visible = new Map(arr(out['visible'], `${what}: visible`).map((x, i) => { const v = snapshotOf(x, `${what}: visible[${i}]`); return [v.step, v.hash] as const; }));
  return { endStateHash: str(out['end_state_hash'], `${what}: end_state_hash`), visible };
}

export function replayFailures(h: Host, record: HostRecord, replay: { endStateHash: string; visible: Map<number, string> }, what: string): string[] {
  const f: string[] = [];
  if (replay.endStateHash !== record.endStateHash) f.push(`${what}: the record replays offline to ${replay.endStateHash}, not its end_state_hash ${record.endStateHash}`);
  const host = visibleAt(h);
  if (host.size === 0) f.push(`${what}: the host printed no step lines`);
  for (let k = 0; k < record.steps; k++) {
    const a = host.get(k);
    const b = replay.visible.get(k);
    if (a === undefined || b === undefined || a !== b) { f.push(`${what}: the replay first differs from the host at step ${k}: host ${String(a)}, replay ${String(b)}`); break; }
  }
  return f;
}

export function snapshotFailures(name: string, snap: Snapshot | null, h: Host, what: string): string[] {
  if (!snap) return [`${what}: ${name} reports no snapshot it applied`];
  const host = visibleAt(h).get(snap.step);
  return host === snap.hash ? [] : [`${what}: ${name}'s state after its last snapshot (step ${snap.step}) hashes ${snap.hash}, the host's at that step ${String(host)}`];
}

export async function visibilityLeak(bin: string, evidence: string, piece: Piece, captures: { player: number; frames: Buffer[] }[], what: string): Promise<CheckReport> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.id, piece.doc);
  const k = s.add({ call: 'visibility_leak', doc: piece.id, captures: captures.map((c) => ({ player: c.player, frames: c.frames.map((b) => b.toString('base64')) })) });
  const r = await runShow(bin, scenario({ evidence, docs: [{ id: piece.id }], calls: s.calls }), what);
  presented(r[0], `${what}: the piece`);
  return checkOf(r[k], what);
}

export interface WireFrame { step: number; baseStep: number; players: number[]; bytes: Buffer }
export function frameOf(bytes: Buffer, what: string): WireFrame {
  expect(bytes.length, `${what}: a snapshot frame holds its 29-byte header and seat count`).toBeGreaterThanOrEqual(29);
  const n = bytes.readUInt8(28);
  return { step: Number(bytes.readBigInt64LE(0)), baseStep: Number(bytes.readBigInt64LE(8)), players: [...bytes.subarray(29, 29 + n)], bytes };
}
export const framesTo = (c: Door['connections'][number], what: string): WireFrame[] =>
  c.received.filter((m) => m.kind === 'binary').map((m, i) => frameOf(m.bytes, `${what}: frame ${i}`));
export function connectionOf(door: Door, token: string, what: string): Door['connections'][number] {
  const c = door.connections.find((x) => x.sent.find((m) => m.kind === 'text')?.json?.['token'] === token);
  expect(c, `${what}: a connection through the door whose first message carries ${token}`).toBeDefined();
  return c!;
}

export function clockFailures(steps: readonly StepLine[], what: string): { failures: string[]; worstUs: number; worstStep: number } {
  const f: string[] = [];
  let worstUs = 0;
  let worstStep = -1;
  if (steps.length === 0) return { failures: [`${what}: the host printed no step lines`], worstUs, worstStep };
  const [first] = steps;
  for (const s of steps) {
    const off = s.startUs - first!.startUs - ((s.step - first!.step) * 1_000_000) / 60;
    if (Math.abs(off) > Math.abs(worstUs)) { worstUs = off; worstStep = s.step; }
    if (Math.abs(off) > STEP_US && f.length === 0) f.push(`${what}: step ${s.step} starts ${(off / 1000).toFixed(2)} ms ${off > 0 ? 'late' : 'early'} against ${s.step - first!.step} ÷ 60 s after the first, beyond one step length (16.7 ms)`);
  }
  return { failures: f, worstUs, worstStep };
}
export const loadNow = (): string => `1-minute load ${(loadavg()[0] ?? 0).toFixed(1)} on ${cpus().length} cores`;

export interface Row { step: number; pos: number[]; visible: string }
export function rowsOf(reply: JsonObject, what: string): Row[] {
  return arr(reply['client'], `${what}: client`).map((x, i) => {
    const r = obj(x, `${what}: client[${i}]`);
    return { step: num(r['step'], `${what}: client[${i}].step`), pos: arr(r['pos'], `${what}: client[${i}].pos`).map((v, j) => num(v, `${what}: client[${i}].pos[${j}]`)), visible: str(r['visible'], `${what}: client[${i}].visible`) };
  });
}

export interface Shaper { host: string; drops: { down: number[]; up: number[] }; passed: { down: number; up: number }; close: () => Promise<void> }
class WsFrames {
  private buf: Buffer = Buffer.alloc(0);
  push(chunk: Buffer): { opcode: number; fin: boolean; raw: Buffer; payload: Buffer }[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out: { opcode: number; fin: boolean; raw: Buffer; payload: Buffer }[] = [];
    for (;;) {
      if (this.buf.length < 2) return out;
      let len = this.buf[1]! & 0x7f;
      let at = 2;
      if (len === 126) { if (this.buf.length < 4) return out; len = this.buf.readUInt16BE(2); at = 4; } else if (len === 127) { if (this.buf.length < 10) return out; len = Number(this.buf.readBigUInt64BE(2)); at = 10; }
      const masked = (this.buf[1]! & 0x80) !== 0;
      const total = at + (masked ? 4 : 0) + len;
      if (this.buf.length < total) return out;
      const raw = Buffer.from(this.buf.subarray(0, total));
      let payload = Buffer.from(raw.subarray(at + (masked ? 4 : 0)));
      if (masked) { const key = raw.subarray(at, at + 4); payload = Buffer.from(payload.map((x, i) => x ^ key[i % 4]!)); }
      out.push({ opcode: this.buf[0]! & 0x0f, fin: (this.buf[0]! & 0x80) !== 0, raw, payload });
      this.buf = this.buf.subarray(total);
    }
  }
}
export async function startShaper(target: string, certs: Certs, o: { oneWayMs: number; loss: number; seed: number; leadSteps: number }): Promise<Shaper> {
  const drops = { down: [] as number[], up: [] as number[] };
  const passed = { down: 0, up: 0 };
  const sockets = new Set<TLSSocket>();
  const draw = { down: rng(o.seed), up: rng(o.seed + 1) };
  let newest = 0;
  const server = createTlsServer({ cert: readFileSync(certs.cert), key: readFileSync(certs.key), ALPNProtocols: ['http/1.1'] }, (down) => {
    const up = tlsConnect({ host: '127.0.0.1', port: Number(target.split(':')[1]), ca: readFileSync(certs.ca), ALPNProtocols: ['http/1.1'] });
    for (const s of [down, up]) { sockets.add(s); s.once('close', () => sockets.delete(s)); s.on('error', () => { down.destroy(); up.destroy(); }); }
    const lane = (from: TLSSocket, to: TLSSocket, way: 'down' | 'up'): void => {
      let head = true;
      let headBuf = Buffer.alloc(0);
      let data = 0;
      let partsDropped = false;
      const frames = new WsFrames();
      const later = (bytes: Buffer): void => { setTimeout(() => { if (!to.destroyed) to.write(bytes); }, o.oneWayMs); };
      from.on('data', (chunk: Buffer) => {
        if (head) {
          headBuf = Buffer.concat([headBuf, chunk]);
          const end = headBuf.indexOf('\r\n\r\n');
          if (end < 0) return;
          head = false;
          const text = headBuf.subarray(0, end + 4).toString('latin1').split('\r\n').filter((l) => !/^sec-websocket-extensions:/i.test(l)).join('\r\n');
          later(Buffer.from(text, 'latin1'));
          chunk = Buffer.from(headBuf.subarray(end + 4));
          if (chunk.length === 0) return;
        }
        for (const f of frames.push(chunk)) {
          if (f.opcode >= 8) { later(f.raw); continue; }
          if (way === 'down' && f.opcode === 2 && f.payload.length >= 8) newest = Math.max(newest, Number(f.payload.readBigInt64LE(0)));
          const starts = f.opcode !== 0;
          if (starts) { data += 1; partsDropped = data > 1 && draw[way]() < o.loss; if (partsDropped) drops[way].push(newest + o.leadSteps); else passed[way] += 1; }
          if (!partsDropped) later(f.raw);
        }
      });
      from.on('end', () => setTimeout(() => to.end(), o.oneWayMs));
    };
    lane(down, up, 'up');
    lane(up, down, 'down');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { host, drops, passed, close: () => new Promise<void>((done) => { for (const s of sockets) s.destroy(); server.close(() => done()); }) };
}

export function settledFailures(rows: readonly Row[], drops: readonly number[], h: Host, plays: readonly Play[], what: string): string[] {
  const f: string[] = [];
  const host = visibleAt(h);
  const sorted = [...drops].sort((a, b) => a - b);
  const settled = (step: number): boolean => { let last = -Infinity; for (const d of sorted) { if (d <= step) last = d; else break; } return step - last >= SETTLE; };
  const byStep = new Map(rows.map((r) => [r.step, r]));
  let compared = 0;
  for (const r of rows) {
    if (!settled(r.step) || !host.has(r.step)) continue;
    compared += 1;
    if (host.get(r.step) !== r.visible) { f.push(`${what}: at settled step ${r.step} the copy shows ${r.visible}, the host's state is ${String(host.get(r.step))}`); break; }
  }
  if (compared < 1000) f.push(`${what}: only ${compared} settled steps were compared with the host's, fewer than 1,000`);
  let shown = 0;
  for (const p of plays) {
    const a = byStep.get(p.step - 1);
    const b = byStep.get(p.step);
    if (!a || !b || !settled(p.step)) continue;
    if (b.pos[0]! - a.pos[0]! !== p.value) { f.push(`${what}: the entry ${p.value} at step ${p.step} moves the shown pos.x by ${b.pos[0]! - a.pos[0]!} on its step`); break; }
    shown += 1;
  }
  if (shown < 200) f.push(`${what}: only ${shown} entry steps are settled and shown, fewer than 200`);
  return f;
}

export function lossFailures(s: Shaper, what: string): string[] {
  const f: string[] = [];
  for (const way of ['down', 'up'] as const) {
    const n = s.drops[way].length;
    const rate = n / Math.max(1, n + s.passed[way]);
    if (n < 30 || rate < 0.03 || rate > 0.07) f.push(`${what}: the shaper dropped ${n} of ${n + s.passed[way]} data messages ${way} (${(rate * 100).toFixed(1)}%), not 3–7% with 30 or more`);
  }
  return f;
}

export function tokenFailures(token: string, served: { requests: { path: string }[] }, reached: readonly Reached[], door: Door, what: string): string[] {
  const f: string[] = [];
  for (const q of served.requests) if (q.path.includes(token)) f.push(`${what}: the request GET ${q.path} to the page's server carries the token`);
  for (const r of reached) {
    if (r.url.includes(token)) f.push(`${what}: the ${r.kind} to ${r.url} (${r.by === 'browser' ? "the browser's log" : 'the page-side log'}) carries the token`);
    for (const [k, v] of Object.entries(r.headers)) if (v.includes(token)) f.push(`${what}: the ${r.kind} to ${r.url} carries the token in its ${k} header`);
  }
  const carrying = door.connections.filter((c) => c.sent.some((m) => m.bytes.includes(Buffer.from(token))) || JSON.stringify(c.request ?? {}).includes(token));
  if (carrying.length !== 1) f.push(`${what}: ${carrying.length} connections to the host carry the token, not exactly the one`);
  for (const c of carrying) {
    if (JSON.stringify(c.request ?? {}).includes(token)) f.push(`${what}: connection ${c.id}'s upgrade request ${c.request?.line ?? ''} carries the token`);
    const data = c.sent.filter((m: Message) => m.kind === 'text' || m.kind === 'binary');
    if (data[0]?.json?.['token'] !== token) f.push(`${what}: connection ${c.id}'s first message is ${show(data[0]?.json ?? data[0]?.kind ?? null, 200)}, not {token, runtime_digest} with the token`);
    if (data.slice(1).some((m) => m.bytes.includes(Buffer.from(token)))) f.push(`${what}: a message after the first on connection ${c.id} carries the token`);
  }
  return f;
}

const whereTo = (url: string, origin: string): { host: string; socket: boolean } => {
  try { const u = new URL(url, origin); return { host: u.host, socket: /^wss?:$/.test(u.protocol) }; } catch { return { host: url, socket: false }; }
};
export function beforeJoinFailures(reached: readonly Reached[], origin: string, what: string): string[] {
  const own = new URL(origin).host;
  return reached.filter((r) => !/^(data|blob|about|chrome|devtools):/.test(r.url) && r.kind !== 'request-headers' && r.kind !== 'websocket-handshake')
    .filter((r) => { const w = whereTo(r.url, origin); return w.host !== own || w.socket || r.kind !== 'request' && r.kind !== 'fetch' && r.kind !== 'xhr'; })
    .map((r) => `${what}: before Join the page opened ${r.kind} to ${whereTo(r.url, origin).host} (${r.url}, ${r.by === 'browser' ? "the browser's log" : 'the page-side log'})`);
}

export interface LiveAsk {
  show: string; hostBin: string; certs: Certs; temp: () => string; closing: (c: () => Promise<void> | void) => void; tokens: string[];
  piece: (host: string) => Piece; front?: (target: string) => Promise<{ host: string; close: () => Promise<void> }>; exportPlanted?: ExportPlanted; planted?: HostPlanted;
}
export interface Live { h: Host; host: string; piece: Piece; origin: string; requests: { path: string; status: number; cookie: string | null }[]; page: (token: string, what: string) => string }
export async function liveHost(o: LiveAsk): Promise<Live> {
  const target = `127.0.0.1:${await freePort()}`;
  let host = target;
  if (o.front) { const f = await o.front(target); o.closing(() => f.close()); host = f.host; }
  const piece = o.piece(`https://${host}`);
  const dir = o.temp();
  const bundle = await exportPiece(o.show, o.temp(), piece, join(dir, 'bundle'), o.exportPlanted);
  const h = await startHost(o.hostBin, dir, { bundle, listen: target, certs: o.certs, tokens: o.tokens, ...(o.planted ? { planted: o.planted } : {}) });
  const served = await serve(bundle);
  o.closing(() => served.stop());
  return { h, host, piece, origin: served.origin, requests: served.requests, page: (token, what) => `${served.origin}/index.html${fragmentFor(h, o.tokens, token, what)}` };
}
