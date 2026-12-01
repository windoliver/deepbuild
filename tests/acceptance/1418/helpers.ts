import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect } from 'vitest';
import { showArgs, showSchema } from '../806/helpers.ts';
import { t26, t96, useWorld, type JsonObject, type Session } from '../1721/helpers.ts';

export { sleep, t26, t96, useWorld, type JsonObject, type Session };

export const AC = {
  rate: '#1418.bd81ec99',
  retry: '#1418.6b8b919c',
  noWait: '#1418.534848b9',
  asBefore: '#1418.8caa7458',
} as const;

export const TEST_MS = 900_000;

export const brief = (v: unknown, n = 900): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export const WIDTH = 64;
export const ROUNDS = 10;
export const FLOOD_MS = 240_000;
export const PROBES = 5;

export const itemId = (k: number): string => `w.d${k}`;
export const PROBE = itemId(0);

export const liveBoard = (): JsonObject => t96.envelope(Array.from({ length: WIDTH }, (_, k) => t96.node(itemId(k), `Dot ${k}`, [k * 8, 40])));

export const moveTo = (id: string, x: number, y: number): JsonObject => t96.set(id, `items/${id}/at/pos`, [x, y, 0]);

export const patchOf = (doc: string, base: number, ops: JsonObject[]): JsonObject =>
  ({ patch: t26.ulid(), doc, base, reason: 'a #1418 acceptance patch', ops });

const isObj = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface Answer { reply: JsonObject; isError: boolean; receivedAt: number }

export async function deepShowOf(s: Session, call: JsonObject, what: string): Promise<Answer> {
  const args = showArgs(call, await showSchema(s.stand));
  for (const until = Date.now() + 90_000; ;) {
    const o = await t26.callTool(s.stand, 'deep_show', args, 300_000);
    const receivedAt = performance.now();
    const reply = o.value as JsonObject | undefined;
    if (reply?.['code'] === 'unavailable' && /nothing was recorded/.test(String(reply['remediation'])) && Date.now() < until) { await sleep(1000); continue; }
    expect(o.protocolError, `${what}: answered as a tool result, not a JSON-RPC error: ${brief(o.reply)}`).toBe(false);
    expect(isObj(reply), `${what}: answers an object: ${brief(o.reply)}`).toBe(true);
    return { reply: reply!, isError: o.isError, receivedAt };
  }
}

export async function drawBoard(s: Session, doc: string): Promise<void> {
  const { reply } = await deepShowOf(s, { doc, document: liveBoard(), include: ['issues'] }, 'deep_show of the whole revision');
  expect(reply['outcome'], `BLOCKED: the session's whole revision of ${WIDTH} dots is presented: ${brief(reply)}`).toBe('presented');
  expect(reply['rev'], `BLOCKED: the whole revision is revision 1: ${brief(reply)}`).toBe(1);
}

export function issuesOf(reply: JsonObject): JsonObject[] {
  return Array.isArray(reply['issues']) ? reply['issues'].filter(isObj) : [];
}

export function codesOf(reply: JsonObject): string[] {
  const codes = issuesOf(reply).map((i) => String(i['code']));
  if (typeof reply['code'] === 'string' && !codes.includes(reply['code'])) codes.push(reply['code']);
  return codes;
}

export const isOverQuota = (reply: JsonObject): boolean => reply['outcome'] !== 'applied' && codesOf(reply).includes('over_quota');

export function retryAfterOf(reply: JsonObject): unknown {
  const issue = issuesOf(reply).find((i) => i['code'] === 'over_quota');
  if (issue && 'retry_after_ms' in issue) return issue['retry_after_ms'];
  return reply['retry_after_ms'];
}

export function carriesRetryAfter(reply: JsonObject): boolean {
  return issuesOf(reply).some((i) => 'retry_after_ms' in i) || 'retry_after_ms' in reply;
}

export interface Sent { patch: JsonObject; answer: Answer }
export interface Flood { sent: Sent[]; refused: Sent[]; rev: number; rounds: number; ms: number }

export const outcomeCounts = (sent: readonly Sent[]): string => {
  const counts = new Map<string, number>();
  for (const s of sent) {
    const key = isOverQuota(s.answer.reply) ? 'refused over_quota' : `${String(s.answer.reply['outcome'])}${codesOf(s.answer.reply).length ? ` (${codesOf(s.answer.reply).join(', ')})` : ''}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${k}: ${n}`).join('; ');
};

export async function floodRound(s: Session, doc: string, base: number, round: number): Promise<Sent[]> {
  const patches = Array.from({ length: WIDTH }, (_, k) => patchOf(doc, base, [moveTo(itemId(k), k * 8, 41 + round)]));
  return Promise.all(patches.map(async (patch) => ({ patch, answer: await deepShowOf(s, { doc, patch }, `deep_show of patch ${String(patch['patch'])}`) })));
}

export const newestRev = (sent: readonly Sent[], rev: number): number =>
  sent.reduce((r, x) => (x.answer.reply['outcome'] === 'applied' && typeof x.answer.reply['rev'] === 'number' ? Math.max(r, x.answer.reply['rev']) : r), rev);

export async function flood(s: Session, doc: string, rev: number, from = 0): Promise<Flood> {
  const started = performance.now();
  const sent: Sent[] = [];
  let round = from;
  for (; round < from + ROUNDS && performance.now() - started < FLOOD_MS; round++) {
    const answers = await floodRound(s, doc, rev, round);
    sent.push(...answers);
    rev = newestRev(answers, rev);
    if (answers.some((a) => isOverQuota(a.answer.reply))) { round++; break; }
  }
  return { sent, refused: sent.filter((x) => isOverQuota(x.answer.reply)), rev, rounds: round - from, ms: performance.now() - started };
}

export function useEvidence(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1418-ev-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const CLOCK = { refresh_hz: 60, lead: 1_411_200, check: 352_800 };
export const atSeconds = (s: number): number => Math.round(s * t96.FLICKS);

export function scenarioWithQuota(evidence: string, quota: JsonObject, calls: JsonObject[]): JsonObject {
  return t96.world(evidence, calls, { clock: CLOCK, quotas: { [t96.ALPHA.id]: quota } });
}

export const alphaCreate = (n: number, at: number): JsonObject =>
  ({ ...t96.send(t96.ASALPHA, t96.patch(t96.P(n), 0, [t96.create(t96.node(`alpha.q${n}`, `Q ${n}`, [n * 10, 300]))])), at });

export const outcomes = (replies: readonly JsonObject[]): string[] => replies.map((r) => String(r['outcome']));
