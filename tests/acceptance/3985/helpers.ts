import { expect } from 'vitest';
import { FULL, TIMEOUT, Script, arr, failsNaming, isObject, none, num, obj, presented, putEvidence, runShow, scenario, show, useBuilds, useChildren, useTemp } from '../549/helpers.ts';
import { taggedValues } from '../3984/helpers.ts';
import { DELTA_WINDOW, INTERVAL, LOSS, PLAYERS, RTT_MS, SETTLE, TOKEN, WATCH, arenaPiece, seated, tagOf, walking, type JsonObject, type JsonValue, type Peer, type Play } from './fixtures.ts';

export { FULL, TIMEOUT, failsNaming, none, useBuilds, useChildren, useTemp };

export const AC = {
  1: 'AC1 #3985.93a1226f',
  2: 'AC2 #3985.a04f59b2',
  3: 'AC3 #3985.f247f4d7',
  4: 'AC4 #3985.2d3d3683',
} as const;

export type Planted = 'client_replays_acked_inputs';

export interface Header { step: number; baseStep: number | null; ackedInputStep: number | null; deltaBytes: number }
export interface Frame { step: number; bytes: Buffer; lost: boolean; header: Header | null }
export interface Sent { step: number; lost: boolean }
export type Vec3 = [number, number, number];
export interface Row {
  step: number;
  pos: Vec3 | null;
  serverPos: Vec3 | null;
  snapshot: { step: number; hash: string } | null;
  unacked: number;
  held: number;
  serverHeld: number;
}
export interface View { peer: number; player: number | null; code: string | null; closedAt: number | null; wire: Frame[]; up: Sent[]; client: Row[] }
export interface Served { peers: Map<number, View>; visible: Map<number, string>; raw: JsonObject }

const nullableNum = (v: JsonValue | undefined): number | null => (typeof v === 'number' ? v : null);
const vec3 = (v: JsonValue | undefined): Vec3 | null =>
  (Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number') ? (v as Vec3) : null);

function headerOf(v: JsonValue | undefined): Header | null {
  if (!isObject(v) || typeof v['step'] !== 'number' || typeof v['delta_bytes'] !== 'number') return null;
  if (!('base_step' in v) || !('acked_input_step' in v)) return null;
  return { step: v['step'], baseStep: nullableNum(v['base_step']), ackedInputStep: nullableNum(v['acked_input_step']), deltaBytes: v['delta_bytes'] };
}

function viewOf(v: JsonObject, what: string): View {
  const wire = arr(v['wire'], `${what}.wire`).map((x, i) => {
    const f = obj(x, `${what}.wire[${i}]`);
    expect(typeof f['bytes'], `${what}.wire[${i}].bytes is base64 text`).toBe('string');
    return { step: num(f['step'], `${what}.wire[${i}].step`), bytes: Buffer.from(f['bytes'] as string, 'base64'), lost: f['lost'] === true, header: headerOf(f['header']) };
  });
  const up = arr(v['up'], `${what}.up`).map((x, i) => {
    const u = obj(x, `${what}.up[${i}]`);
    return { step: num(u['step'], `${what}.up[${i}].step`), lost: u['lost'] === true };
  });
  const client = arr(v['client'], `${what}.client`).map((x, i) => {
    const r = obj(x, `${what}.client[${i}]`);
    const s = r['snapshot'];
    return {
      step: num(r['step'], `${what}.client[${i}].step`),
      pos: vec3(r['pos']),
      serverPos: vec3(r['server_pos']),
      snapshot: isObject(s) && typeof s['step'] === 'number' ? { step: s['step'], hash: String(s['hash']) } : null,
      unacked: num(r['unacked'], `${what}.client[${i}].unacked`),
      held: num(r['held'], `${what}.client[${i}].held`),
      serverHeld: num(r['server_held'], `${what}.client[${i}].server_held`),
    };
  });
  return {
    peer: num(v['peer'], `${what}.peer`), player: nullableNum(v['player']), code: typeof v['code'] === 'string' ? v['code'] : null,
    closedAt: nullableNum(v['closed_at']), wire, up, client,
  };
}

export interface ServeAsk { steps: number; peers: Peer[]; visibleAt?: number[]; planted?: Planted }

export async function serveArena(bin: string, evidence: string, what: string, ask: ServeAsk): Promise<Served> {
  const piece = arenaPiece();
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.id, piece.doc);
  const k = s.add({
    call: 'serve', doc: piece.id, steps: ask.steps, tokens: [TOKEN], peers: ask.peers as unknown as JsonObject[], packets: [], visible_at: ask.visibleAt ?? [], watch: WATCH,
  });
  const sc = scenario({ evidence, docs: [{ id: piece.id }], calls: s.calls });
  const r = await runShow(bin, ask.planted ? { ...sc, planted: ask.planted } : sc, what);
  presented(r[0], `${what}: the arena piece`);
  const reply = obj(r[k], what);
  expect(reply['code'], `${what}: serve answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const peers = new Map<number, View>();
  for (const [i, x] of arr(reply['peers'], `${what}.peers`).entries()) {
    if (!isObject(x)) continue;
    const v = viewOf(x, `${what}.peers[${i}]`);
    peers.set(v.peer, v);
  }
  const visible = new Map<number, string>();
  for (const [i, x] of arr(reply['visible'], `${what}.visible`).entries()) {
    const h = obj(x, `${what}.visible[${i}]`);
    visible.set(num(h['step'], `${what}.visible[${i}].step`), String(h['hash']));
  }
  return { peers, visible, raw: reply };
}

export function connectedFailures(s: Served, peers: readonly number[], what: string): string[] {
  const f: string[] = [];
  for (const p of peers) {
    const v = s.peers.get(p);
    if (!v) f.push(`${what}: serve's reply has no view of peer ${p}`);
    else if (v.player !== p || v.code !== null || v.closedAt !== null) f.push(`${what}: peer ${p} is player ${String(v.player)} with code ${String(v.code)}, closed at ${String(v.closedAt)}, not player ${p} connected to the end`);
    else if (v.wire.length === 0) f.push(`${what}: player ${p}'s socket carries no bytes`);
    else if (v.client.length === 0) f.push(`${what}: player ${p}'s client reports no rows`);
  }
  return f;
}

export function headerFailures(v: View, what: string): string[] {
  const f: string[] = [];
  for (const [i, fr] of v.wire.entries()) {
    const h = fr.header;
    if (!h) { f.push(`${what}: frame ${i} (step ${fr.step}) on player ${v.peer}'s socket has no header {step, base_step, acked_input_step, delta_bytes}`); continue; }
    if (h.step !== fr.step) f.push(`${what}: frame ${i}'s header step ${h.step} is not its step ${fr.step}`);
    if (h.baseStep !== null && !(Number.isInteger(h.baseStep) && h.baseStep < h.step)) f.push(`${what}: frame ${i} (step ${h.step}) is a delta against base_step ${h.baseStep}, not an earlier step`);
    if (h.baseStep !== null && h.step - h.baseStep > DELTA_WINDOW * INTERVAL) f.push(`${what}: frame ${i} (step ${h.step}) is a delta against base_step ${h.baseStep}, past the ${DELTA_WINDOW}-snapshot delta window`);
    if (!(Number.isInteger(h.deltaBytes) && h.deltaBytes >= 0 && h.deltaBytes <= fr.bytes.length)) f.push(`${what}: frame ${i}'s delta_bytes ${h.deltaBytes} is not a byte count within its ${fr.bytes.length} bytes`);
    if (f.length > 10) break;
  }
  return f;
}

export const baselineOf = (v: View): Frame | undefined => v.wire.find((fr) => fr.header?.baseStep === null && !fr.lost);

export function fullSnapshotFailures(v: View, what: string): string[] {
  const b = baselineOf(v);
  if (!b) return [`${what}: player ${v.peer}'s socket carries no full baseline frame (base_step null)`];
  const missing = Array.from({ length: PLAYERS }, (_, k) => k + 1).filter((p) => !taggedValues(b.bytes, tagOf(p)).includes(tagOf(p)));
  return missing.length ? [`${what}: player ${v.peer}'s baseline frame at step ${b.step} lacks the tag of players ${missing.join(', ')}, so it is not the full state`] : [];
}

export function intervalRatio(v: View, from: number, to: number): { ratio: number; frames: number; bytes: number; full: number } {
  const full = baselineOf(v)?.bytes.length ?? Number.NaN;
  const inside = v.wire.filter((fr) => fr.step >= from && fr.step < to);
  const bytes = inside.reduce((a, fr) => a + fr.bytes.length, 0);
  return { ratio: bytes / (inside.length * full), frames: inside.length, bytes, full };
}

const samePos = (a: Vec3 | null, b: Vec3 | null): boolean => a !== null && b !== null && a.every((c, i) => c === b[i]);

export function dropSteps(v: View): number[] {
  return [...v.wire.filter((fr) => fr.lost).map((fr) => fr.step), ...v.up.filter((u) => u.lost).map((u) => u.step)].sort((a, b) => a - b);
}

export function settledRows(v: View): Row[] {
  const drops = dropSteps(v);
  return v.client.filter((r) => !drops.some((d) => d <= r.step && r.step - d < SETTLE));
}

export function convergenceFailures(v: View, steps: number, what: string): string[] {
  const f: string[] = [];
  const have = new Set(v.client.map((r) => r.step));
  const gaps = Array.from({ length: steps - 1 }, (_, k) => k + 1).filter((k) => !have.has(k));
  if (gaps.length) f.push(`${what}: player ${v.peer}'s client reports no row at ${gaps.length} steps, the first ${gaps[0]}`);
  const off = settledRows(v).filter((r) => !samePos(r.pos, r.serverPos));
  if (off.length) {
    const r = off[0]!;
    f.push(`${what}: player ${v.peer}'s position at step ${r.step} is ${show(r.pos)}, not the server's ${show(r.serverPos)}, ${SETTLE} or more steps after the last dropped packet (position convergence fails at ${off.length} settled steps)`);
  }
  let last = -Infinity;
  for (const r of v.client) {
    if (r.snapshot && r.snapshot.step < last) { f.push(`${what}: player ${v.peer}'s client applies snapshot ${r.snapshot.step} at step ${r.step} after snapshot ${last}, backward`); break; }
    if (r.snapshot) last = r.snapshot.step;
  }
  return f;
}

export function immediacyFailures(v: View, plays: readonly { step: number; value: number }[], minimum: number, what: string): string[] {
  const settled = new Map(settledRows(v).map((r) => [r.step, r]));
  const f: string[] = [];
  let seen = 0;
  for (const p of plays) {
    const now = settled.get(p.step);
    const before = settled.get(p.step - 1);
    if (!now?.pos || !before?.pos) continue;
    seen++;
    const moved = now.pos[0] - before.pos[0];
    if (moved !== p.value) { f.push(`${what}: player ${v.peer}'s input ${p.value} at step ${p.step} moves its shown position by ${moved} on that step, not ${p.value}`); if (f.length > 5) break; }
  }
  if (seen < minimum) f.push(`${what}: only ${seen} of player ${v.peer}'s input steps fall where the client has settled, fewer than ${minimum}`);
  return f;
}

export function lossFailures(v: View, rate: number, what: string): string[] {
  const f: string[] = [];
  const down = v.wire.filter((fr) => fr.lost).length / Math.max(1, v.wire.length);
  const up = v.up.filter((u) => u.lost).length / Math.max(1, v.up.length);
  for (const [dir, got, n] of [['server-to-client', down, v.wire.length], ['client-to-server', up, v.up.length]] as const) {
    if (n === 0 || got < rate * 0.6 || got > rate * 1.4) f.push(`${what}: player ${v.peer}'s ${dir} link drops ${(got * 100).toFixed(2)}% of ${n} packets, not about ${rate * 100}%`);
  }
  const drops = dropSteps(v);
  const isolated = drops.filter((d, i) => (drops[i + 1] ?? Infinity) - d > SETTLE).length;
  if (isolated < 30) f.push(`${what}: player ${v.peer}'s link has ${isolated} dropped packets followed by ${SETTLE} quiet steps, fewer than 30`);
  return f;
}

export function predictionFailures(s: Served, peers: readonly { peer: number; plays: readonly { step: number; value: number }[] }[], steps: number, loss: number, what: string): string[] {
  const f = connectedFailures(s, peers.map((p) => p.peer), what);
  for (const p of peers) {
    const v = s.peers.get(p.peer);
    if (!v) continue;
    f.push(...headerFailures(v, what), ...lossFailures(v, loss, what), ...convergenceFailures(v, steps, what), ...immediacyFailures(v, p.plays, 200, what));
  }
  return f;
}

export const LOSSY_STEPS = 3600;
export const lossyPeers = (): (Peer & { plays: Play[] })[] =>
  [1, 2].map((peer) => ({ ...seated(peer, { link: { rtt_ms: RTT_MS, loss: LOSS, seed: 3984 + peer } }), plays: walking(1, LOSSY_STEPS - 1) }));

export const serveLossy = (bin: string, evidence: string, what: string, planted?: Planted): Promise<Served> =>
  serveArena(bin, evidence, what, { steps: LOSSY_STEPS, peers: lossyPeers(), ...(planted ? { planted } : {}) });
