import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  FULL, REPO, Script, TIMEOUT, arr, blocked, failsNaming, isObject, none, num, obj, presented, putEvidence, runShow, scenario, show, useBuilds, useChildren, useTemp,
} from '../549/helpers.ts';
import { DOC, TOKEN, armyProgram, serverDoc, type JsonObject, type JsonValue, type Packet, type Peer, type ServerFields } from './fixtures.ts';

export { FULL, TIMEOUT, failsNaming, none, show, useBuilds, useChildren, useTemp };

export const AC = {
  1: 'AC1 #3983.5636ed03',
  2: 'AC2 #3983.636c2143',
  3: 'AC3 #3983.20e503ed',
  4: 'AC4 #3983.b9cc6bd9',
} as const;

export type Planted = 'server_trusts_client_positions';

export interface Received { type: string; step: number; raw: JsonObject }
export interface PeerView {
  peer: number;
  player: number | null;
  code: string | null;
  closedAt: number | null;
  received: Received[];
  baseline: { step: number; visibleHash: string } | null;
  spawns: { player: number; step: number }[];
  visible: Map<number, string>;
  raw: JsonObject;
}
export interface Rejected { peer: number; step: number; type: string; raw: JsonObject }
export interface ServerRecord { steps: number; track: JsonObject[]; joins: JsonObject[]; leaves: JsonObject[]; endStateHash: string; raw: JsonObject }
export interface Served {
  peers: PeerView[];
  rejected: Rejected[];
  hashes: Map<number, string>;
  visible: Map<number, string>;
  record: ServerRecord;
  endStateHash: string;
  tickMs: number[];
  raw: JsonObject;
}

const nullableNum = (v: JsonValue | undefined): number | null => (typeof v === 'number' ? v : null);
const nullableStr = (v: JsonValue | undefined): string | null => (typeof v === 'string' ? v : null);

function stepHashes(v: JsonValue | undefined, what: string): Map<number, string> {
  const m = new Map<number, string>();
  for (const [i, x] of arr(v, what).entries()) {
    const h = obj(x, `${what}[${i}]`);
    m.set(num(h['step'], `${what}[${i}].step`), String(h['hash']));
  }
  return m;
}

function peerViewOf(v: JsonValue | undefined, what: string): PeerView {
  const p = obj(v, what);
  const received = arr(p['received'], `${what}.received`).map((x, i) => {
    const r = obj(x, `${what}.received[${i}]`);
    return { type: String(r['type']), step: num(r['step'], `${what}.received[${i}].step`), raw: r };
  });
  const b = p['baseline'];
  const baseline = isObject(b) ? { step: num(b['step'], `${what}.baseline.step`), visibleHash: String(b['visible_hash']) } : null;
  const spawns = arr(p['spawns'], `${what}.spawns`).map((x, i) => {
    const s = obj(x, `${what}.spawns[${i}]`);
    return { player: num(s['player'], `${what}.spawns[${i}].player`), step: num(s['step'], `${what}.spawns[${i}].step`) };
  });
  return {
    peer: num(p['peer'], `${what}.peer`), player: nullableNum(p['player']), code: nullableStr(p['code']), closedAt: nullableNum(p['closed_at']),
    received, baseline, spawns, visible: stepHashes(p['visible'], `${what}.visible`), raw: p,
  };
}

function recordOf(v: JsonValue | undefined, what: string): ServerRecord {
  const r = obj(v, what);
  return {
    steps: num(r['steps'], `${what}.steps`),
    track: arr(r['track'], `${what}.track`).map((x, i) => obj(x, `${what}.track[${i}]`)),
    joins: arr(r['joins'], `${what}.joins`).map((x, i) => obj(x, `${what}.joins[${i}]`)),
    leaves: arr(r['leaves'], `${what}.leaves`).map((x, i) => obj(x, `${what}.leaves[${i}]`)),
    endStateHash: String(r['end_state_hash']),
    raw: r,
  };
}

export function servedOf(reply: JsonObject | undefined, what: string): Served {
  const s = obj(reply, what);
  expect(s['code'], `${what}: serve answers, not refuses: ${show(s, 1500)}`).toBeUndefined();
  const rejected = arr(s['rejected'], `${what}.rejected`).map((x, i) => {
    const r = obj(x, `${what}.rejected[${i}]`);
    return { peer: num(r['peer'], `${what}.rejected[${i}].peer`), step: num(r['step'], `${what}.rejected[${i}].step`), type: String(r['type']), raw: r };
  });
  const endStateHash = s['end_state_hash'];
  expect(typeof endStateHash === 'string' && /^[0-9a-f]{16,64}$/.test(endStateHash), `${what}: end_state_hash is lower-case hex, got ${show(endStateHash)}`).toBe(true);
  return {
    peers: arr(s['peers'], `${what}.peers`).map((x, i) => peerViewOf(x, `${what}.peers[${i}]`)).sort((a, b) => a.peer - b.peer),
    rejected,
    hashes: stepHashes(s['hashes'], `${what}.hashes`),
    visible: stepHashes(s['visible'], `${what}.visible`),
    record: recordOf(s['record'], `${what}.record`),
    endStateHash: endStateHash as string,
    tickMs: arr(s['tick_ms'], `${what}.tick_ms`).map((x, i) => num(x, `${what}.tick_ms[${i}]`)),
    raw: s,
  };
}

export interface ServeAsk {
  steps: number;
  peers: Peer[];
  packets?: Packet[];
  visibleAt?: number[];
  fields?: Partial<ServerFields>;
  planted?: Planted;
}

export async function serve(bin: string, evidence: string, what: string, ask: ServeAsk): Promise<Served> {
  const program = armyProgram();
  putEvidence(evidence, program.bytes);
  const s = new Script();
  s.present(DOC.server, serverDoc(program, ask.fields));
  const k = s.add({
    call: 'serve', doc: DOC.server, steps: ask.steps, tokens: [TOKEN], peers: ask.peers as unknown as JsonValue[],
    packets: (ask.packets ?? []) as unknown as JsonValue[], visible_at: ask.visibleAt ?? [],
  });
  const sc = scenario({ evidence, docs: [{ id: DOC.server }], calls: s.calls });
  const r = await runShow(bin, ask.planted ? { ...sc, planted: ask.planted } : sc, what);
  presented(r[0], `${what}: the server piece`);
  return servedOf(r[k], what);
}

export async function serverReplay(bin: string, evidence: string, what: string, record: JsonObject): Promise<{ endStateHash: string; raw: JsonObject }> {
  const program = armyProgram();
  putEvidence(evidence, program.bytes);
  const s = new Script();
  s.present(DOC.server, serverDoc(program));
  const k = s.add({ call: 'server_replay', doc: DOC.server, record });
  const r = await runShow(bin, scenario({ evidence, docs: [{ id: DOC.server }], calls: s.calls }), what);
  presented(r[0], `${what}: the server piece`);
  const out = obj(r[k], what);
  expect(out['code'], `${what}: server_replay answers, not refuses: ${show(out, 1500)}`).toBeUndefined();
  return { endStateHash: String(out['end_state_hash']), raw: out };
}

export function hashChangeFailures(served: Served, control: Served, what: string): string[] {
  const f: string[] = [];
  if (served.hashes.size === 0) f.push(`${what}: the server reports no step hashes`);
  for (const [step, hash] of control.hashes) {
    const got = served.hashes.get(step);
    if (got !== hash) { f.push(`${what}: the server's state at step ${step} is ${String(got)}, not the run without the packets' ${hash}`); break; }
  }
  if (served.endStateHash !== control.endStateHash) f.push(`${what}: end_state_hash ${served.endStateHash} differs from the run without the packets' ${control.endStateHash}`);
  return f;
}

export function rejectedFailures(served: Served, packets: Packet[], what: string): string[] {
  const f: string[] = [];
  for (const p of packets) {
    if (!served.rejected.some((r) => r.peer === p.peer && r.step === p.step)) f.push(`${what}: the ${String(p.packet['type'])} packet peer ${p.peer} sent at step ${p.step} (player_id ${String(p.packet['player_id'])}) is not in rejected: ${show(served.rejected, 600)}`);
  }
  return f;
}

export function p95(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? Number.NaN;
}

export function loadReading(): { load: number; cores: number } {
  return { load: loadavg()[0] ?? 0, cores: cpus().length };
}

export function useReleaseShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3983-release-'));
    const r = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-show', '--no-default-features', '--features', FULL], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' },
    });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo build --release failed:\n${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-show'), join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, 'the release deep-show builds').toBe('');
    return join(dir, 'deep-show');
  };
}
