import { expect } from 'vitest';
import {
  FULL, Script, TIMEOUT, arr, failsNaming, isObject, none, num, obj, presented, promptOf, putEvidence, runShow, scenario, show, str,
  useBuilds, useChildren, useCleanup, useTemp, type Prompt,
} from '../549/helpers.ts';
import { checkOf, copiesOf, firstParted, lowestNamed, rollbacksOf, sameHashes, type Check, type Copy551 } from '../551/helpers.ts';
import { STEP, type JsonObject, type JsonValue, type Plays, type Program } from './fixtures.ts';

export {
  FULL, TIMEOUT, failsNaming, firstParted, isObject, lowestNamed, none, num, obj, rollbacksOf, sameHashes, show, str, useBuilds, useChildren, useCleanup, useTemp,
};
export type { Check, Copy551, Prompt };

export const AC = {
  1: 'AC1 #554.239c2af1',
  2: 'AC2 #554.8570eb5f',
  3: 'AC3 #554.c4c4be26',
  4: 'AC4 #554.144b88ca',
  5: 'AC5 #554.45fb3a34',
} as const;

export type Planted =
  | 'net_port_sends_predicted'
  | 'net_copy1_fetches_too'
  | 'net_port_readings_every_copy'
  | 'net_keeps_replaced_map_entry'
  | 'net_bridge_at_next_step';

export interface Deliver { player: number; step: number; to: number; at: number }
export interface Relay { seed: number; back?: { up_to: number } | { exactly: number }; deliver?: Deliver[] }
export interface BridgeSend { player: number; at: number; plugin: string; payload: JsonObject }
export interface MatchAsk {
  document: JsonObject;
  programs: Program[];
  steps: number;
  plays: Plays;
  relay?: Relay;
  check?: 'net.rollback';
  connect?: string[];
  feeds?: Record<string, { step: number; value: number }[]>;
  bridge?: BridgeSend[];
  install?: { plugin: string; manifest: JsonObject };
  planted?: Planted;
}
export interface HubCall { player: number; source: string; step: number; outcome: string; why: string | null; raw: JsonObject }
export interface Matched { copies: Copy551[]; check: Check | null; hubCalls: HubCall[] | null; prompt: Prompt | null; reply: JsonObject }

export function hubCallsOf(reply: JsonObject, what: string): HubCall[] | null {
  if (!Array.isArray(reply['hub_calls'])) return null;
  return reply['hub_calls'].map((x, i) => {
    const r = obj(x, `${what}: hub_calls[${i}]`);
    return {
      player: num(r['player'], `${what}: hub_calls[${i}].player`), source: str(r['source'], `${what}: hub_calls[${i}].source`), step: num(r['step'], `${what}: hub_calls[${i}].step`),
      outcome: str(r['outcome'], `${what}: hub_calls[${i}].outcome`), why: typeof r['why'] === 'string' ? r['why'] : null, raw: r,
    };
  });
}

export async function playMatch(bin: string, evidence: string, what: string, a: MatchAsk): Promise<Matched> {
  for (const p of a.programs) putEvidence(evidence, p.bytes);
  const doc = String(a.document['id']);
  const s = new Script();
  s.present(doc, a.document);
  if (a.install) s.add({ call: 'install', plugin: a.install.plugin, manifest: a.install.manifest });
  const scope = s.scope();
  const m = s.add({
    call: 'match', doc, steps: a.steps, plays: a.plays as unknown as JsonObject,
    ...(a.relay ? { relay: a.relay as unknown as JsonObject } : {}), ...(a.check ? { check: a.check } : {}),
    ...(a.connect ? { connect: a.connect } : {}), ...(a.feeds ? { feeds: a.feeds as unknown as JsonObject } : {}),
    ...(a.bridge ? { bridge: a.bridge as unknown as JsonValue[] } : {}),
  });
  const sc = { ...scenario({ evidence, docs: [{ id: doc }], calls: s.calls }), ...(a.planted ? { planted: a.planted } : {}) };
  const r = await runShow(bin, sc, what);
  presented(r[0], `${what}: the piece`);
  if (a.install) expect(r[1]!['installed'], `${what}: ${a.install.plugin} installs: ${show(r[1], 800)}`).toBe(true);
  return {
    copies: copiesOf(r[m], 2, what), check: a.check ? checkOf(r[m], what) : null, hubCalls: hubCallsOf(r[m]!, what),
    prompt: promptOf(r[scope], `${what}: the Join prompt`), reply: r[m]!,
  };
}

export const stepOf = (t: number): number => Math.round(t / STEP);
export interface Raw { step: number; player: number; writer: string; key: string; value: JsonValue; raw: JsonObject }
export function trackOf(c: Copy551, what: string): Raw[] {
  const rec = obj(c.raw['record'], `${what}: copy ${c.player}'s record`);
  return arr(rec['track'], `${what}: copy ${c.player}'s record.track`).map((x, i) => {
    const e = obj(x, `${what}: record.track[${i}]`);
    const key = typeof e['reading'] === 'string' ? `reading:${String(e['reading']).replace(/^reading:/, '')}` : String(e['control'] ?? '');
    return { step: stepOf(num(e['t'], `${what}: record.track[${i}].t`)), player: num(e['player'], `${what}: record.track[${i}].player`), writer: String(e['writer'] ?? ''), key, value: e['value'] ?? null, raw: e };
  });
}
export const readingsIn = (c: Copy551, reading: string, what: string): Raw[] => trackOf(c, what).filter((e) => e.key === `reading:${reading}`);
export const lineOf = (e: Raw): string => `step ${e.step} player ${e.player} ${e.key} ${JSON.stringify(e.value)}`;

export function sameLines(a: string[], b: string[], what: string): string[] {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return [`${what}: they part at line ${i}: ${a[i] ?? 'nothing'} and ${b[i] ?? 'nothing'}`];
  return [];
}

export function portOf(c: Copy551, port: string, what: string): JsonObject {
  const ports = obj(c.raw['ports'], `${what}: copy ${c.player}'s ports (each port's state, what its plug-in received and what it took in); its report holds ${Object.keys(c.raw).join(', ')}`);
  return obj(ports[port], `${what}: copy ${c.player}'s ports.${port}`);
}
export interface Out { step: number; entries: JsonObject[]; rows: JsonObject[] }
export function outsOf(c: Copy551, port: string, what: string): Out[] {
  return arr(portOf(c, port, what)['received'], `${what}: copy ${c.player}'s ports.${port}.received`).map((x, i) => obj(obj(x, `${what}: received[${i}]`)['message'], `${what}: received[${i}].message`))
    .filter((m) => 'step' in m).map((m, i) => ({
      step: num(m['step'], `${what}: Out ${i}.step`),
      entries: Array.isArray(m['entries']) ? m['entries'].filter(isObject) : [],
      rows: Array.isArray(m['rows']) ? m['rows'].filter(isObject) : [],
    }));
}

const canon = (v: JsonValue | undefined): string =>
  Array.isArray(v) ? `[${v.map(canon).join(',')}]` : isObject(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v ?? null);
export const sentEntries = (outs: Out[]): string[] => outs.flatMap((o) => o.entries.map(canon));

export function confirmedSendFailures(c: Copy551, outs: Out[], control: string, item: string, what: string): string[] {
  const f: string[] = [];
  const confirmed = c.record?.confirmed ?? -1;
  let last = -1;
  for (const o of outs) {
    if (o.step <= last) f.push(`${what}: copy ${c.player}'s port sent step ${o.step} again after step ${last}`);
    if (o.step > confirmed) f.push(`${what}: copy ${c.player}'s port sent step ${o.step}, past its confirmed step ${confirmed}`);
    last = Math.max(last, o.step);
  }
  const want = new Map<number, string[]>();
  const add = (s: number, line: string): void => { want.set(s, [...(want.get(s) ?? []), line]); };
  for (const e of trackOf(c, what)) if (e.key === control && e.step <= confirmed) add(e.step, `entry player ${e.player} ${JSON.stringify(e.value)}`);
  for (const r of c.occurrences ?? []) if (r['item'] === item && num(r['step'], 'row step') <= confirmed) add(num(r['step'], 'row step'), `row ${JSON.stringify(r['note'] ?? null)}`);
  const got = new Map<number, string[]>();
  for (const o of outs) {
    for (const e of o.entries) got.set(o.step, [...(got.get(o.step) ?? []), `entry player ${JSON.stringify(e['player'] ?? null)} ${JSON.stringify(e['value'] ?? null)}`]);
    for (const r of o.rows) got.set(o.step, [...(got.get(o.step) ?? []), `row ${JSON.stringify(r['note'] ?? null)}`]);
  }
  const steps = [...new Set([...want.keys(), ...got.keys()])].sort((a, b) => a - b);
  for (const s of steps) {
    const w = (want.get(s) ?? []).sort().join('; '); const g = (got.get(s) ?? []).sort().join('; ');
    if (w !== g) f.push(`${what}: copy ${c.player}'s port sent for step ${s} [${g}], and the confirmed run holds [${w}]`);
  }
  return f;
}

export function bridgeFailures(copies: Copy551[], sends: BridgeSend[], delay: number, what: string): string[] {
  const f: string[] = [];
  const [one, two] = copies as [Copy551, Copy551];
  const back = one.rolledBack ?? [];
  for (const b of sends) {
    const want = b.at + 1 + delay;
    const mine = trackOf(two, what).filter((e) => e.key === 'tilt' && e.player === 2 && Math.abs(e.step - want) <= delay + 1);
    const theirs = trackOf(one, what).filter((e) => e.key === 'tilt' && e.player === 2 && Math.abs(e.step - want) <= delay + 1);
    const got = mine[0];
    if (!got) { f.push(`${what}: copy 2 recorded no bridge entry near step ${want}`); continue; }
    if (got.step !== want) f.push(`${what}: the bridge entry that reached copy 2 after step ${b.at} is stamped at step ${got.step}, not ${want}`);
    if (got.writer !== 'plugin' || got.raw['plugin'] !== b.plugin) f.push(`${what}: copy 2's bridge entry at step ${got.step} has writer ${got.writer} and plugin ${show(got.raw['plugin'] ?? null)}`);
    if (!theirs.some((e) => e.step === got.step)) f.push(`${what}: player 1's copy holds the bridge entry of step ${got.step} at ${theirs.map((e) => e.step).join(', ') || 'no step'}`);
    const rolled = back.filter((r) => r.to <= got.step && r.from >= got.step);
    if (rolled.length) f.push(`${what}: player 1 rolled back over step ${got.step} for the bridge entry stamped there (${JSON.stringify(rolled)})`);
  }
  return f;
}
