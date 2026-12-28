import { expect } from 'vitest';
import {
  FULL, TIMEOUT, Script, arr, checkOf, failsNaming, isObject, none, num, obj, presented, putEvidence, runShow, scenario, show, useBuilds, useChildren, useTemp, type CheckReport,
} from '../549/helpers.ts';
import { CARD_PLAYERS, CARD_STEPS, CARDS_PATH, HAND, TOKEN, cardId, cardsPiece, seatedPeers, type JsonObject, type Peer, type Piece } from './fixtures.ts';

export { FULL, TIMEOUT, failsNaming, none, useBuilds, useChildren, useTemp };

export const AC = {
  1: 'AC1 #3984.5f9f7838',
  2: 'AC2 #3984.95f59adb',
  3: 'AC3 #3984.523fd58e',
  4: 'AC4 #3984.44ef9de0',
} as const;

export type Planted = 'server_broadcasts_full_state';
export const LEAK = 'net.visibility_leak';

export interface Frame { step: number; bytes: Buffer }
export interface Capture { peer: number; player: number | null; code: string | null; wire: Frame[] }
export interface Captured { peers: Map<number, Capture>; check: CheckReport; raw: JsonObject }

export interface CaptureAsk { piece: Piece; steps: number; peers: Peer[]; planted?: Planted }

function captureOf(v: JsonObject, what: string): Capture {
  const wire = arr(v['wire'], `${what}.wire`).map((x, i) => {
    const f = obj(x, `${what}.wire[${i}]`);
    expect(typeof f['bytes'], `${what}.wire[${i}].bytes is base64 text`).toBe('string');
    return { step: num(f['step'], `${what}.wire[${i}].step`), bytes: Buffer.from(f['bytes'] as string, 'base64') };
  });
  return {
    peer: num(v['peer'], `${what}.peer`),
    player: typeof v['player'] === 'number' ? v['player'] : null,
    code: typeof v['code'] === 'string' ? v['code'] : null,
    wire,
  };
}

export async function serveCaptured(bin: string, evidence: string, what: string, ask: CaptureAsk): Promise<Captured> {
  putEvidence(evidence, ask.piece.program.bytes);
  const s = new Script();
  s.present(ask.piece.id, ask.piece.doc);
  const k = s.add({
    call: 'serve', doc: ask.piece.id, steps: ask.steps, tokens: [TOKEN], peers: ask.peers as unknown as JsonObject[], packets: [], visible_at: [], check: LEAK,
  });
  const sc = scenario({ evidence, docs: [{ id: ask.piece.id }], calls: s.calls });
  const r = await runShow(bin, ask.planted ? { ...sc, planted: ask.planted } : sc, what);
  presented(r[0], `${what}: the server piece`);
  const reply = obj(r[k], what);
  expect(reply['code'], `${what}: serve answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const peers = new Map<number, Capture>();
  for (const [i, x] of arr(reply['peers'], `${what}.peers`).entries()) {
    if (!isObject(x)) continue;
    const c = captureOf(x, `${what}.peers[${i}]`);
    peers.set(c.peer, c);
  }
  return { peers, check: checkOf(reply, what), raw: reply };
}

export function seatedFailures(c: Captured, players: readonly number[], what: string): string[] {
  const f: string[] = [];
  for (const p of players) {
    const v = c.peers.get(p);
    if (!v) f.push(`${what}: serve's reply has no view of peer ${p}`);
    else if (v.player !== p || v.code !== null) f.push(`${what}: peer ${p} is seated as player ${String(v.player)} with code ${String(v.code)}, not as player ${p}`);
    else if (v.wire.length === 0) f.push(`${what}: player ${p}'s socket carries no bytes`);
  }
  return f;
}

const inBand = (v: number, base: number): boolean => Number.isInteger(v) && v >= base && v < base + 1_000_000;

export function taggedValues(bytes: Buffer, base: number): number[] {
  const out = new Set<number>();
  for (let i = 0; i + 8 <= bytes.length; i++) {
    for (const v of [bytes.readDoubleLE(i), Number(bytes.readBigInt64LE(i))]) if (inBand(v, base)) out.add(v);
  }
  for (const m of bytes.toString('latin1').matchAll(/\d+/g)) { const v = Number(m[0]); if (inBand(v, base)) out.add(v); }
  return [...out];
}

export const valuesOnWire = (cap: Capture, base: number): Set<number> => new Set(cap.wire.flatMap((f) => taggedValues(f.bytes, base)));

export const stepsCarrying = (cap: Capture, base: number): number[] =>
  [...new Set(cap.wire.filter((f) => taggedValues(f.bytes, base).length > 0).map((f) => f.step))].sort((a, b) => a - b);

export function guardFailures(check: CheckReport, what: string): string[] {
  const f: string[] = [];
  if (check.kind !== LEAK) f.push(`${what}: the check is ${check.kind}, not ${LEAK}`);
  if (check.verdict !== 'PASS') f.push(`${what}: ${LEAK} gives ${check.verdict}, not PASS`);
  for (const x of check.failures) f.push(`${what}: guard: ${String(x['code'])} {player: ${String(x['player'])}, array_path: ${String(x['array_path'])}, index: ${String(x['index'])}}`);
  return f;
}

export async function serveCards(bin: string, evidence: string, what: string, planted?: Planted): Promise<Captured> {
  return serveCaptured(bin, evidence, what, { piece: cardsPiece(), steps: CARD_STEPS, peers: seatedPeers(CARD_PLAYERS), ...(planted ? { planted } : {}) });
}

export function secretHandFailures(c: Captured, what: string): string[] {
  const f = seatedFailures(c, [1], what);
  const one = c.peers.get(1);
  if (!one) return f;
  for (let owner = 2; owner <= CARD_PLAYERS; owner++) {
    const leaked = [...valuesOnWire(one, cardId(owner, 0))];
    if (leaked.length) f.push(`${what}: player 1's socket carries ${leaked.length} of player ${owner}'s secret card IDs from ${CARDS_PATH}, at steps ${stepsCarrying(one, cardId(owner, 0)).slice(0, 5).join(', ')}`);
  }
  const own = valuesOnWire(one, cardId(1, 0)).size;
  if (own < CARD_STEPS - HAND) f.push(`${what}: player 1's socket carries ${own} of its own ${CARD_STEPS} card IDs, fewer than ${CARD_STEPS - HAND}`);
  return [...f, ...guardFailures(c.check, what)];
}
