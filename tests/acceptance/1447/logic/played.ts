import { expect } from 'vitest';
import { LogicProcess, openCall, show, stepCall, type JsonObject, type JsonValue, type Program } from './helpers.ts';
import { PLAIN_WRITES } from './programs.ts';

export const STEPS = 600;
const CHUNK = 60;
const WIND = 'wind';

export function plainPiece(program: Program): JsonObject {
  return {
    seed: 1447_09,
    sources: { [WIND]: { shape: 'scalar', delivery: 'each', max_per_step: 16 } },
    items: { gauge: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: [`reading:${WIND}`], writes: PLAIN_WRITES as unknown as JsonObject } } },
    assets: { [program.sha]: program.b64 },
  };
}

export interface Played { records: JsonObject[]; deepHashes: JsonValue[]; track: JsonValue; stepNs: number }
export async function play(p: LogicProcess, piece: JsonObject, what: string): Promise<Played> {
  const { reply: opened } = await p.call(openCall(piece));
  expect(opened['ok'], `${what}: open admits the piece with no live block: ${show(opened)}`).toBe(true);
  const session = String(opened['session']);
  const records: JsonObject[] = [];
  const deepHashes: JsonValue[] = [];
  let track: JsonValue = null;
  const perStep: number[] = [];
  for (let from = 0; from < STEPS; from += CHUNK) {
    const asOf = Math.round((from * 1_000_000) / 60);
    const { reply: appended } = await p.call({ call: 'append', session, entry: { reading: `reading:${WIND}`, value: (from % 420) / 48, as_of: asOf }, arrived: asOf });
    expect(appended['ok'], `${what}: append of a wind value before step ${from}: ${show(appended)}`).toBe(true);
    const { reply, ns } = await p.call(stepCall(session, from + CHUNK - 1));
    expect(reply['ok'], `${what}: steps ${from} to ${from + CHUNK - 1}: ${show(reply)}`).toBe(true);
    perStep.push(ns / CHUNK);
    records.push(...(reply['steps'] as JsonObject[]));
    deepHashes.push(reply['deep_hash'] ?? null);
    track = reply['track'] ?? null;
  }
  const sorted = [...perStep].sort((a, b) => a - b);
  return { records, deepHashes, track, stepNs: (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2 };
}

export const drawn = (r: JsonObject): string => JSON.stringify([r['step'], Object.entries((r['items'] ?? {}) as JsonObject).map(([id, x]) => [id, (x as JsonObject)['hash']]).sort(), Object.entries((r['arrays'] ?? {}) as JsonObject).sort()]);
